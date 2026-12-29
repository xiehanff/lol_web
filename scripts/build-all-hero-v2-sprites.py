"""Rebuild the entire V2 roster at the shared atlas density (Pillow required)."""
from pathlib import Path
import importlib.util
import json
import runpy
import sys

ROOT = Path(__file__).resolve().parents[1]
spec = importlib.util.spec_from_file_location("hero_builder", ROOT / "scripts/build-hero-v2-sprites.py")
builder = importlib.util.module_from_spec(spec)
spec.loader.exec_module(builder)
DETAIL = "--detail" in sys.argv
HEIGHTS = {"garen": 62, "pantheon": 57, "tryndamere": 60}

for path in sorted((ROOT / "client/src/heroV2Manifests").glob("*.json")):
    m = json.loads(path.read_text(encoding="utf8"))
    builder.build(m["id"], m.get("cellSize", 64), HEIGHTS.get(m["id"], 51), density=4 if DETAIL else builder.DENSITY, detail=DETAIL)
if DETAIL:
    builder.base.SOURCE=ROOT / "art-source/vi-v2"
    builder.base.build(density=4,detail=True)
else:
    for name in ("build-vi-v2-sprites.py", "register-ashe-walk.py", "refine-blitzcrank-v2-walk.py", "refine-malphite-v2-walk.py"):
        runpy.run_path(str(ROOT / "scripts" / name), run_name="__main__")
