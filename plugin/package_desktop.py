"""Package only the client entry point, never the server plugin."""
from pathlib import Path
from zipfile import ZipFile, ZIP_DEFLATED

root = Path(__file__).resolve().parent
with ZipFile(root / 'AI-Limits-Desktop.zip', 'w', ZIP_DEFLATED) as archive:
    archive.write(root / 'desktop/package.json', 'ai-limits/package.json')
    archive.write(root / 'dist/gui-experimental.cjs', 'ai-limits/dist/gui-experimental.cjs')
