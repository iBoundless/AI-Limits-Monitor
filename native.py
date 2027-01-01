"""Server-only quota readers. Never log raw terminal or RPC output."""
import json
import os
import pty
import re
import select
import signal
import subprocess
import termios
import time
from pathlib import Path
from contextlib import contextmanager
from datetime import datetime, timedelta, timezone


@contextmanager
def child(args, **options):
    with subprocess.Popen(args, start_new_session=True, **options) as proc:
        try:
            yield proc
        finally:
            if proc.poll() is None:
                try:
                    os.killpg(proc.pid, signal.SIGTERM)
                    proc.wait(timeout=2)
                except subprocess.TimeoutExpired:
                    os.killpg(proc.pid, signal.SIGKILL)
                except ProcessLookupError:
                    pass


def read_chunk(fd, deadline):
    if not select.select([fd], [], [], max(0, deadline-time.monotonic()))[0]:
        raise TimeoutError
    chunk = os.read(fd, 65536)
    if not chunk:
        raise EOFError
    return chunk


def codex_read():
    with child(['codex','app-server'], stdin=-1, stdout=-1, stderr=subprocess.DEVNULL) as proc:
        deadline = time.monotonic()+15
        buffer = b''
        for request in (
            {'method':'initialize','id':1,'params':{'clientInfo':{'name':'ai-limits','version':'1'}}},
            {'method':'initialized'},
            {'method':'account/rateLimits/read','id':2},
        ):
            proc.stdin.write(json.dumps(request).encode()+b'\n')
            proc.stdin.flush()
            if 'id' not in request:
                continue
            while True:
                while b'\n' not in buffer:
                    buffer += read_chunk(proc.stdout.fileno(),deadline)
                    if len(buffer)>2**20:
                        raise ValueError
                line,buffer = buffer.split(b'\n',1)
                msg = json.loads(line)
                if msg.get('id')==request['id'] and 'method' not in msg:
                    result = msg['result']
                    break
        return result


def utc(value):
    return value.isoformat().replace('+00:00','Z')


def reset_time(text, now):
    match = re.search(r'Resets (?:(\w{3}) (\d{1,2}),? )?(\d{1,2})(?::(\d\d))?\s*(am|pm) \(UTC\)',text,re.I)
    if not match:
        return None
    month,day,hour,minute,ampm = match.groups()
    try:
        when = now.replace(hour=int(hour)%12+12*(ampm.lower()=='pm'),minute=int(minute or 0),second=0,microsecond=0)
        if month:
            when = when.replace(month=time.strptime(month,'%b').tm_mon,day=int(day))
        if when < now:
            when = when.replace(year=now.year+1) if month else when+timedelta(days=1)
        return utc(when) if when-now < timedelta(days=8) else None
    except ValueError:
        return None


def claude_rows(text, now):
    text = re.sub(r'\x1b\[[0-?]*[ -/]*[@-~]', ' ', text)
    text = ' '.join(text.split())
    rows = {}
    for section in re.split(r'(?=Current (?:session|week))', text):
        match = re.match(r'Current (session|week \(all models\))[^%]{0,200}?\b(\d{1,3})% used',section)
        if match and int(match[2])<=100:
            period = '5h' if match[1]=='session' else 'weekly'
            rows[period] = ('Claude',period,100-int(match[2]),reset_time(section,now))
    return list(rows.values())


def claude_read():
    config = Path.home()/'.config/ai-limits/claude-cwd'
    cwd = config.read_text().strip() if config.is_file() else Path(__file__).resolve().parent
    master,slave = pty.openpty()
    try:
        termios.tcsetwinsize(slave,(55,140))
        with child(['claude','/usage'],stdin=slave,stdout=slave,stderr=slave,
                   cwd=cwd,
                   env=dict(os.environ,TERM='xterm-256color',TZ='UTC',LC_ALL='C.UTF-8',
                            AGENTMEMORY_SDK_CHILD='1')) as proc:
            deadline = time.monotonic()+15
            buf = bytearray()
            rows = []
            while len(buf)<1024*1024 and proc.poll() is None:
                try:
                    buf.extend(read_chunk(master,deadline))
                except TimeoutError:
                    if rows:
                        break
                    raise
                text = buf.decode(errors='ignore')
                if 'trust' in text.lower() and 'safety' in text.lower():
                    raise PermissionError('Claude requires workspace approval')
                rows = claude_rows(text,datetime.now(timezone.utc))
                if rows:
                    deadline = min(deadline,time.monotonic()+1)
                elif "Couldn't load usage" in text:
                    break
            return rows
    finally:
        os.close(slave)
        os.close(master)
