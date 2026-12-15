import json
import math
import sqlite3
from pathlib import Path
from urllib.request import Request, build_opener, HTTPRedirectHandler, ProxyHandler

URLS = {
    'deepseek':'https://api.deepseek.com/user/balance',
    'kimi-code-plan-global':'https://api.kimi.com/coding/v1/usages',
    'zai-coding-plan':'https://api.z.ai/api/monitor/usage/quota/limit',
}


class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, *args):
        return None


def decode(provider, body):
    if provider == 'deepseek':
        return {item['currency']:float(item['total_balance'])
                for item in body['balance_infos']
                if item['currency'] in ('USD','CNY') and math.isfinite(float(item['total_balance']))}
    if provider == 'zai-coding-plan':
        return {w['type']:100-w['percentage'] for w in body.get('data',{}).get('limits',[])
                if 0 <= w['percentage'] <= 100}
    usage = body.get('usage',{})
    if usage.get('limit') and 'remaining' in usage:
        return {'remaining':round(100*float(usage['remaining'])/float(usage['limit']),1)}
    return {}


def check(provider):
    path = Path.home()/'.local/share/opencode/opencode.db'
    try:
        with sqlite3.connect(path.as_uri()+'?mode=ro',uri=True) as db:
            row = db.execute("SELECT json_extract(value,'$.key') FROM credential "
                             "WHERE active=1 AND integration_id=?", (provider,)).fetchone()
        if not row or not row[0]:
            return {'status':'нет активного ключа'}
        req = Request(URLS[provider],headers={'Authorization':'Bearer '+row[0]})
        with build_opener(ProxyHandler({}),NoRedirect).open(req,timeout=8) as response:
            body = json.load(response)
        values = decode(provider,body)
        return {'status':'ok' if values else 'нет данных', 'values':values}
    except (OSError, sqlite3.Error, ValueError, TypeError, KeyError, AttributeError, ArithmeticError):
        return {'status':'ошибка API'}


def crossing(before, after):
    if before == 0 and after > 0 or before <= 20 < after:
        return 'reset'
    return next((n for n in (0,5,10,20) if after <= n < before),None)


def forecast(points, reset):
    if len(points)<2 or not reset:
        return None
    t, left = points[-1]
    duration = t-points[0][0]
    spent = points[0][1]-left
    if duration>=3600 and spent>0 and left>0:
        seconds = left*duration/spent
        if t+seconds<reset:
            return round(seconds/3600,2)
