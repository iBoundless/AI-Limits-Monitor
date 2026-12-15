import json
import subprocess


def probe(argv: list[str]) -> tuple[str, dict | list | None]:
    try:
        result = subprocess.run(argv, capture_output=True, timeout=15,
                                stdin=subprocess.DEVNULL, check=True)
        data = json.loads(result.stdout) if not result.returncode else None
        if isinstance(data, (dict, list)):
            return "ok", data
    except FileNotFoundError:
        return "missing", None
    except subprocess.TimeoutExpired:
        return "timeout", None
    except (OSError, subprocess.CalledProcessError, ValueError):
        pass
    return "error", None


def remaining(used: float | None) -> float | None:
    if type(used) in (int, float) and 0 <= used <= 100:
        return 100 - used
    return None


def window_key(source: str, account: str, pool: str, window: str) -> tuple[str, ...]:
    """Source identifies a connection. Only pass confirmed provider-qualified pools."""
    if account and pool and window:
        return "shared", account, pool, window
    return "local", source, account, pool, window
