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

ROOT = Path(__file__).resolve().parent
DB = ROOT / 'history.sqlite'
NAMES = {'codex':'Codex', 'claude':'Claude', 'agy':'Antigravity'}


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
        usage = data[0]['usage']
        for field in ('primary', 'secondary'):
            w = usage.get(field) or {}
            value = remaining(w.get('usedPercent'))
            if value is not None:
                minutes = w.get('windowMinutes')
                period = {300:'5h', 10080:'weekly'}.get(minutes, field)
                rows.append((NAMES[source], period, round(value, 1), w.get('resetsAt')))
    return rows


def fetch(source):
    cmd = (['agy','usage','--json'] if source == 'agy' else
           ['codexbar','usage','--provider',source,'--json'])
    status, data = probe(cmd)
    try:
        rows = parse(source, data) if status == 'ok' else []
    except (KeyError, TypeError, AttributeError, IndexError):
        rows = []
    return {'source':source, 'status':('empty' if status=='ok' and not rows else status),
            'rows':rows}


def snapshot(force=False):
    with sqlite3.connect(DB, timeout=25) as db:
        db.execute('CREATE TABLE IF NOT EXISTS samples(ts INTEGER PRIMARY KEY, payload TEXT)')
        db.execute('BEGIN IMMEDIATE')
        last = db.execute('SELECT ts,payload FROM samples ORDER BY ts DESC LIMIT 1').fetchone()
        if not force and last and time.time()-last[0] < 300:
            return json.loads(last[1])
        with ThreadPoolExecutor(3) as pool:
            groups = list(pool.map(fetch, NAMES))
        now = int(time.time())
        result = {'ts':now, 'groups':groups}
        db.execute('INSERT OR REPLACE INTO samples VALUES (?,?)',(now,json.dumps(result)))
        db.execute('DELETE FROM samples WHERE ts < ?', (now-31*86400,))
        return result


class Handler(BaseHTTPRequestHandler):
    def do_GET(self):
        if self.headers.get('Host','').split(':')[0] not in ('127.0.0.1','localhost'):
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
                    'SELECT payload FROM samples ORDER BY ts'))+']').encode()
        else:
            return self.send_error(404)
        self.send_response(200)
        self.send_header('Content-Type',mime+'; charset=utf-8')
        self.send_header('Cache-Control','no-store')
        self.end_headers()
        self.wfile.write(body)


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
            for group in result['groups']:
                if not group['rows']:
                    print(group['source'], 'нет данных:', group['status'])
                for name,window,value,reset in group['rows']:
                    print(f'{name:23} {window:7} {value:5.1f}%  {reset or "не указан"}')
