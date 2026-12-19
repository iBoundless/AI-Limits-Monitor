#!/usr/bin/env python3
import argparse
import json
import os
import sqlite3
import time
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from audit import probe, remaining
from extra import URLS, check, crossing, forecast
from datetime import datetime, timezone
from native import claude_read, codex_read, utc

ROOT = Path(__file__).resolve().parent
DB = ROOT / 'history.sqlite'
NAMES = {'codex':'Codex', 'claude':'Claude', 'agy':'Antigravity'}


def inventory(data):
    models = {}
    for item in (data or {}).get('data',[]):
        if item.get('enabled') and item.get('type','chat')=='chat':
            models.setdefault(item['providerID'],[]).append(item['name'])
    return models


def accounts_match():
    try:
        path = Path.home()/'.local/share/opencode/opencode.db'
        with sqlite3.connect(path.as_uri()+'?mode=ro',uri=True) as db:
            row = db.execute("SELECT json_extract(value,'$.metadata.accountID') FROM credential "
                             "WHERE integration_id='openai' AND active=1").fetchone()
        cli = json.loads((Path.home()/'.codex/auth.json').read_text())['tokens']['account_id']
        if row and row[0] and cli:
            return row[0]==cli
    except (OSError,ValueError,KeyError,TypeError,sqlite3.Error):
        pass
    return None


def parse(source, data):
    rows = []
    if source == 'agy':
        for group in data['command']['data']['groups']:
            for bucket in group['buckets']:
                value = bucket.get('remaining_fraction')
                if type(value) in (float, int) and 0 <= value <= 1:
                    rows.append((group['name'], bucket['window'], round(value*100, 1),
                                 bucket.get('reset_time')))
    else:
        usage = data['rateLimits']
        for field in ('primary', 'secondary'):
            w = usage.get(field) or {}
            value = remaining(w.get('usedPercent'))
            if value is not None:
                minutes = w.get('windowDurationMins')
                period = {300:'5h', 10080:'weekly'}.get(minutes, field)
                reset = w.get('resetsAt')
                rows.append((NAMES[source], period, round(value, 1),
                             utc(datetime.fromtimestamp(reset,timezone.utc)) if reset is not None else None))
    return rows


FAST, SLOW, MIN_FORCE = 60, 300, 30


def blocked(source, data):
    """Provider-reported exhaustion, independent of rounded percentages."""
    if source != 'codex':
        return False
    limits = data.get('rateLimits') or {}
    return data.get('ordinaryUsageAllowed') is False or bool(limits.get('rateLimitReachedType'))


def interval(payload):
    rows = [r for g in (payload or {}).get('groups',[]) for r in g.get('rows',[])]
    return FAST if any(r[2] < 20 for r in rows) else SLOW


def reuse(last, now, force):
    if not last:
        return False
    age = now - last['ts']
    if force:
        return age < MIN_FORCE
    return 'extra' in last and age < interval(last)


def fetch(source):
    status,rows,stop = 'ok',[],False
    try:
        if source=='codex':
            data = codex_read()
            rows = parse(source,data)
            stop = blocked(source,data)
        elif source=='claude':
            rows = claude_read()
        else:
            status,data = probe(['agy','usage','--json'])
            rows = parse(source,data) if status=='ok' else []
    except FileNotFoundError:
        status = 'missing'
    except TimeoutError:
        status = 'timeout'
    except PermissionError:
        status = 'permission'
    except (KeyError, TypeError, AttributeError, IndexError, OSError, EOFError, ValueError, OverflowError):
        status = 'error'
    return {'source':source, 'status':('empty' if status=='ok' and not rows else status),
            'rows':rows, 'blocked':stop}


def snapshot(force=False):
    with sqlite3.connect(DB, timeout=25) as db:
        db.execute('CREATE TABLE IF NOT EXISTS samples(ts INTEGER PRIMARY KEY, payload TEXT)')
        db.execute('BEGIN IMMEDIATE')
        last = db.execute('SELECT ts,payload FROM samples ORDER BY ts DESC LIMIT 1').fetchone()
        previous = json.loads(last[1]) if last else None
        if reuse(previous, time.time(), force):
            return previous
        with ThreadPoolExecutor(7) as pool:
            catalog = pool.submit(probe,['opencode','api','get','/api/model'])
            jobs = pool.map(fetch, NAMES)
            extra = dict(zip(URLS,pool.map(check,URLS)))
            groups = list(jobs)
        now = int(time.time())
        old = previous or {}
        prior = {(g['source'],n,w):v for g in old.get('groups',[]) for n,w,v,_ in g['rows']}
        alerts = []
        was_blocked = {g['source'] for g in old.get('groups',[]) if g.get('blocked')}
        for g in groups:
            if g.get('blocked') and g['source'] not in was_blocked:
                alerts.append(f"{NAMES[g['source']]}: лимит исчерпан")
        for g in groups:
            for n,w,v,_ in g['rows']:
                event = crossing(prior.get((g['source'],n,w),v),v)
                if event is not None:
                    alerts.append(f'{n} {w}: {v}%')
        runs = {}
        for ts,payload in db.execute('SELECT ts,payload FROM samples WHERE ts>=? ORDER BY ts',(now-86400,)):
            for g in json.loads(payload)['groups']:
                for n,w,v,_ in g['rows']:
                    runs.setdefault((g['source'],n,w),[]).append((ts,v))
        risks = {}
        for g in groups:
            for n,w,v,reset in g['rows']:
                if not reset:
                    continue
                try:
                    end = datetime.fromisoformat(reset).timestamp()
                except (ValueError,TypeError):
                    continue
                points = [(now,v)]
                for t,x in reversed(runs.get((g['source'],n,w),[])):
                    if points[-1][0]-t>650 or x<points[-1][1]:
                        break
                    points.append((t,x))
                eta = forecast(points[::-1],end)
                if eta is not None:
                    label = f'{n} {w}'
                    risks[label] = eta
                    if label not in old.get('risks',{}):
                        alerts.append(f'{label}: прогноз исчерпания через {eta} ч')
        result = {'ts':now, 'groups':groups, 'extra':extra, 'alerts':alerts,'risks':risks}
        result['models'] = inventory(catalog.result()[1])
        result['sameOpenAIAccount'] = accounts_match()
        db.execute('INSERT OR REPLACE INTO samples VALUES (?,?)',(now,json.dumps(result)))
        db.execute('DELETE FROM samples WHERE ts < ?', (now-31*86400,))
        return result


class Handler(BaseHTTPRequestHandler):
    def local(self):
        return self.headers.get('Host','').split(':')[0] in ('127.0.0.1','localhost')

    def reply(self, body, mime='application/json'):
        self.send_response(200)
        self.send_header('Content-Type',mime+'; charset=utf-8')
        self.send_header('Cache-Control','no-store')
        self.end_headers()
        self.wfile.write(body)

    def do_POST(self):
        # Custom header forces a CORS preflight, so other sites cannot trigger refreshes.
        if not self.local() or self.headers.get('X-AI-Limits') != '1':
            return self.send_error(403)
        if self.path != '/refresh':
            return self.send_error(404)
        self.reply(json.dumps(snapshot(force=True)).encode())

    def do_GET(self):
        if not self.local():
            return self.send_error(403)
        mime = 'application/json'
        if self.path == '/':
            body = (ROOT/'index.html').read_bytes()
            mime = 'text/html'
        elif self.path == '/limits':
            body = json.dumps(snapshot()).encode()
        elif self.path == '/history':
            with sqlite3.connect(DB) as db:
                body = ('['+','.join(x[0] for x in db.execute(
                    "SELECT CASE WHEN ts=(SELECT MAX(ts) FROM samples) THEN payload "
                    "ELSE json_remove(payload,'$.models','$.extra') END FROM samples ORDER BY ts"))+']').encode()
        else:
            return self.send_error(404)
        self.reply(body, mime)


if __name__ == '__main__':
    os.umask(0o077)
    parser = argparse.ArgumentParser()
    for option in ('serve','refresh','json'):
        parser.add_argument('--'+option, action='store_true')
    args = parser.parse_args()
    if args.serve:
        with ThreadingHTTPServer(('127.0.0.1',8765),Handler) as server:
            server.timeout = 5
            while True:
                snapshot()
                server.handle_request()
    else:
        result = snapshot(args.refresh)
        if args.json:
            print(json.dumps(result,ensure_ascii=False))
        else:
            print('AI Limits  |  Остаток  |  Сброс UTC    Замер:',time.strftime('%F %T %Z',time.localtime(result['ts'])))
            age = time.time()-result['ts']
            if age > interval(result)+60:
                print(f'ВНИМАНИЕ: данные устарели на {int(age//60)} мин. Обновить: limits --refresh')
            for group in result['groups']:
                if group.get('blocked'):
                    print(f"{NAMES[group['source']]}: ⛔ ЛИМИТ ИСЧЕРПАН (по данным провайдера)")
                if not group['rows']:
                    print(group['source'], 'нет данных:', group['status'])
                for name,window,value,reset in group['rows']:
                    print(f'{name:23} {window:7} {value:5.1f}%  {reset or "не указан"}')
            for name,entry in result['extra'].items():
                print(name,entry.get('values') or entry['status'])
