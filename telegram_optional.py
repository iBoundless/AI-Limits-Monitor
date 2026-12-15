"""Optional private chat bot. Requires separate environment configuration."""
import json
import os
import time
from urllib.request import Request, urlopen
from tools_ai import get_limits, get_available_models, get_usage_history


def authorized(message, owner):
    chat = message.get('chat',{})
    return (chat.get('type')=='private' and chat.get('id')==owner
            and message.get('from',{}).get('id')==owner)


def reply(command, state):
    if command=='/balance':
        return '\n'.join(f"{p}: {d.get('values') or d['status']}" for p,d in state['extra'].items())
    if command=='/forecast':
        return '\n'.join(f'{k}: {v} ч' for k,v in state['risks'].items()) or 'Нет выявленных рисков или недостаточно истории'
    if command=='/available':
        return '\n'.join(' / '.join(pair) for pair in get_available_models()) or 'Нет данных'
    if command=='/stats':
        samples = get_usage_history(24)
        values = {}
        for s in samples:
            for group in s['groups']:
                for n,w,v,_ in group['rows']:
                    values.setdefault((n,w),[]).append(v)
        return 'За сутки, минимум / максимум:\n'+'\n'.join(
            f'{n} {w}: {min(v)}% / {max(v)}%' for (n,w),v in values.items())
    if command in ('/limits','/claude','/codex'):
        return '\n'.join(f'{n} {w}: {v}% · {reset or "нет времени сброса"}'
                         for g in state['groups'] if command=='/limits' or command=='/'+g['source']
                         for n,w,v,reset in g['rows']) or 'Нет данных'
    return '/limits /claude /codex /stats /forecast /available /balance'


def main():
    token = os.environ['AI_LIMITS_BOT_TOKEN']
    owner = int(os.environ['AI_LIMITS_CHAT_ID'])
    def call(method, **params):
        request = Request('https://api.telegram.org/bot'+token+'/'+method,
                          data=json.dumps(params).encode(),headers={'Content-Type':'application/json'})
        with urlopen(request,timeout=45) as r:
            return json.load(r)['result']
    offset = 0
    last = 0
    while True:
        try:
            state = get_limits()
            if state['ts']>last and state['alerts']:
                call('sendMessage',chat_id=owner,text='\n'.join(state['alerts']))
            last = state['ts']
            for update in call('getUpdates',offset=offset,timeout=25,allowed_updates=['message']):
                offset = update['update_id']+1
                msg = update.get('message',{})
                if authorized(msg,owner) and msg.get('text','').startswith('/'):
                    call('sendMessage',chat_id=owner,text=reply(msg['text'].split()[0],state))
        except (OSError,ValueError,KeyError):
            time.sleep(30)


if __name__=='__main__':
    main()
