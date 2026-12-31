"""Generate the lightweight lobby thumbnails from the current authored atlas.
Usage: uv run --with pillow python scripts/build-lobby-roster.py
No pose/dimension changes to battle assets.
"""
from pathlib import Path
import hashlib
import json
from PIL import Image

root = Path(__file__).resolve().parents[1]
manifests = root / 'client/src/heroV2Manifests'
art = root / 'client/public/art'
records = {m['id']: m for p in manifests.glob('*.json') if (m := json.loads(p.read_text()))}
records['vi'] = {'id': 'vi', 'cellSize': 64, 'poses': {'idle': 0}, 'columns': 12}
cell, columns = 72, 8
ids = sorted(records)
rows = (len(ids) + columns - 1) // columns
source_hashes = {}
sheet = Image.new('RGBA', (columns * cell, rows * cell))
for index, hero in enumerate(ids):
    m = records[hero]
    source_cell = m.get('cellSize', 64) * 2
    atlas = art / f'{hero}-v2/atlas.png'
    source_hashes[hero] = hashlib.sha256(atlas.read_bytes()).hexdigest()
    with Image.open(atlas) as im:
        assert im.size == (source_cell * m['columns'], source_cell * 4), hero
        # Front-facing idle. Preserve transparent padding, exact character and colors.
        x = m['poses']['idle'] * source_cell
        thumb = im.crop((x, 0, x + source_cell, source_cell)).convert('RGBA')
        thumb.thumbnail((cell, cell), Image.Resampling.LANCZOS)
        assert thumb.getbbox(), hero
        sheet.paste(thumb, (index % columns * cell, index // columns * cell))
target = art / 'lobby-roster.webp'
sheet.save(target, 'WEBP', lossless=True, method=6)
revision = hashlib.sha256(target.read_bytes()).hexdigest()[:16]
(root / 'client/src/lobbyRoster.json').write_text(json.dumps(
    {'revision': revision, 'cell': cell, 'columns': columns, 'ids': ids, 'sourceHashes': source_hashes}, ensure_ascii=False, indent=2) + '\n')
print(len(ids), 'heroes,', target.stat().st_size, 'bytes')
