"""Rebuild the entire current V2 roster at 2x or 4x density (Pillow required)."""
import argparse
from pathlib import Path
import importlib.util
import json

ROOT=Path(__file__).resolve().parents[1]
spec=importlib.util.spec_from_file_location("hero_builder",ROOT/"scripts/build-hero-v2-sprites.py")
builder=importlib.util.module_from_spec(spec)
spec.loader.exec_module(builder)

def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--detail",action="store_true")
    args=parser.parse_args()
    density=4 if args.detail else builder.DENSITY
    for path in sorted((ROOT/"client/src/heroV2Manifests").glob("*.json")):
        manifest=json.loads(path.read_text(encoding="utf8"))
        builder.build(manifest["id"],density=density,detail=args.detail)
    builder.build("vi",density=density,detail=args.detail)

if __name__=="__main__":
    main()
