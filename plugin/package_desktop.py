"""Package only the client GUI plugin, never the server plugin.

The archive holds ai-limits/plugin.toml, ready to unpack into the Desktop plugins folder
(Windows: %APPDATA%\\rune-opencode\\plugins).
"""
from pathlib import Path
from zipfile import ZipFile, ZIP_DEFLATED

root = Path(__file__).resolve().parent
gui = root / 'gui'
with ZipFile(root / 'AI-Limits-Desktop.zip', 'w', ZIP_DEFLATED) as archive:
    for path in sorted(gui.rglob('*')):
        if path.is_file():
            archive.write(path, f'ai-limits/{path.relative_to(gui).as_posix()}')
