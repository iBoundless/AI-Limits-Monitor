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
