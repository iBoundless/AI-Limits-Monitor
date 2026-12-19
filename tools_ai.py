import json
import time
from urllib.request import urlopen
from mcp.server.fastmcp import FastMCP

mcp = FastMCP("AI Limits")


def read(path):
    with urlopen('http://127.0.0.1:8765/'+path, timeout=25) as response:
        return json.load(response)


@mcp.tool()
def get_limits() -> dict:
    """Snapshot. Rows: quota group, window, percent remaining, reset UTC or null.
    Group 'blocked' true means the provider reports the limit as exhausted.
    'age_seconds' is the snapshot age; treat values above 'stale_after' as outdated."""
    state = read('limits')
    state['age_seconds'] = int(time.time()-state['ts'])
    low = any(r[2] < 20 for g in state.get('groups',[]) for r in g['rows'])
    state['stale_after'] = (60 if low else 300)+60
    return state


@mcp.tool()
def get_model_limits(model: str) -> list:
    """Search quota group names or sources (codex, claude, agy)."""
    state = get_limits()
    if state.get('sameOpenAIAccount') and any(model.casefold()==name.casefold() for name in state.get('models',{}).get('openai',[])):
        model = 'codex'
    return [[g['source'],*row] for g in state['groups'] for row in g['rows']
            if model.casefold() in (g['source']+' '+row[0]).casefold()]


@mcp.tool()
def get_available_models() -> list:
    """Quota groups with positive remaining quota in all reported windows, not blocked by the provider."""
    stopped = {g['source'] for g in get_limits()['groups'] if g.get('blocked')}
    groups = {}
    for source, name, _, value, _ in get_model_limits(''):
        if source in stopped:
            continue
        groups.setdefault((source,name),[]).append(value)
    return [list(key) for key, values in groups.items() if min(values)>0]


@mcp.tool()
def get_reset_times() -> list:
    """Source, group, window and UTC reset if known."""
    return [[source,name,window,reset] for source,name,window,_,reset in get_model_limits('')]


@mcp.tool()
def get_usage_history(hours: int = 24) -> list:
    """Last snapshot per hour, up to 30 days. Timestamps are Unix seconds."""
    start = time.time()-3600*max(1,min(hours,720))
    return list({s['ts']//3600:s for s in read('history') if s['ts']>=start}.values())


if __name__ == '__main__':
    mcp.run()
