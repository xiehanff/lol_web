"""Pack selected CC0 8way-pixel-effects sheets, preserving source frame pivots.
Usage: python scripts/build-pixel-vfx.py /path/to/8way-pixel-effects
Requires Pillow. No network or upstream code execution.
"""
from pathlib import Path
import hashlib
import json
import math
import subprocess
import sys
from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
ASSETS = ROOT / "client/public/art/pixel-vfx"
RADIAL = """light_hit heavy_hit block_spark ice_shatter cold_mist root_snare thorn_burst
earth_slam combo_burst leaf_gust lightning_strike nightmare_eye dark_spikes blood_burst shadow_hands smoke_bomb gear_burst
explosion flame_pillar meteor heal shield_break ember_burst""".split()
DIRECTIONAL = "ground_crack quick_cut claw_swipe fireball orb shadow_bolt plasma_shot rock_throw air_bullet".split()
COMMIT = "884cf3132ae1926889dc764182b7ef2885044cfa"

def main():
    source = Path(sys.argv[1]).resolve()
    assert subprocess.check_output(["git", "-C", str(source), "rev-parse", "HEAD"], text=True).strip() == COMMIT
    sheets = source / "docs/sheets"
    frames, meta, hashes = [], {}, {}
    for name in RADIAL + DIRECTIONAL:
        raw = (sheets / (name + ".json")).read_bytes()
        png = (sheets / (name + ".png")).read_bytes()
        d = json.loads(raw)
        assert d["license"] == "CC0-1.0" and not d["split"]
        hashes[name] = {"png": hashlib.sha256(png).hexdigest(), "json": hashlib.sha256(raw).hexdigest()}
        im = Image.open(sheets / (name + ".png")).convert("RGBA")
        if name == "combo_burst":
            # Lee Sin's chi is warm gold, not ice blue. Alpha & source pivots
            # are unchanged; document the deterministic CC0 palette derivative.
            hashes[name]["transform"] = "HSV hue -108 modulo 256; preserve alpha"
            h, s, v = im.convert("RGB").convert("HSV").split()
            colored = Image.merge("HSV", (h.point(lambda hue:(hue-108)%256), s, v)).convert("RGBA")
            colored.putalpha(im.getchannel("A"))
            im=colored
        cell = d["cell"]
        rows = []
        for row in range(8 if name in DIRECTIONAL else 1):
            row_frames = []
            for col in range(d["frames"]):
                tile = im.crop((col*cell,row*cell,(col+1)*cell,(row+1)*cell))
                box = tile.getchannel("A").getbbox()
                if not box:
                    row_frames.append(None)
                    continue
                cropped = tile.crop(box)
                key = f"{name}/{row}/{col}"
                px, py = d["pivot"][row]
                row_frames.append([key, (px-box[0])/cropped.width, (py-box[1])/cropped.height])
                frames.append((key, cropped))
            rows.append(row_frames)
        meta[name] = {"fps":d["fps"],"loop":d["loop"],"cell":cell,"rows":rows}
    # Deterministic height-sorted shelf pack with transparent 2px gutters.
    width = 2048
    x=y=shelf=0
    rects, placed = {}, []
    for key, tile in sorted(frames,key=lambda a:(-a[1].height,-a[1].width,a[0])):
        w,h=tile.size
        if x+w+4>width:
            y+=shelf;x=shelf=0
        rects[key]={"frame":{"x":x+2,"y":y+2,"w":w,"h":h},"rotated":False,"trimmed":False,
                    "spriteSourceSize":{"x":0,"y":0,"w":w,"h":h},"sourceSize":{"w":w,"h":h}}
        placed.append((tile,x+2,y+2))
        x+=w+4;shelf=max(shelf,h+4)
    height=math.ceil((y+shelf)/64)*64
    assert width*height*4<=16*1024*1024, (width,height)
    atlas=Image.new("RGBA",(width,height))
    for tile,px,py in placed:atlas.paste(tile,(px,py))
    ASSETS.mkdir(parents=True,exist_ok=True)
    atlas.save(ASSETS/"atlas.png", optimize=True)
    digest=hashlib.sha256((ASSETS/"atlas.png").read_bytes()).hexdigest()
    (ROOT/"client/src/fx/pixelEffectAtlas.json").write_text(json.dumps({"width":width,"height":height,"revision":digest[:12],"atlas":{"frames":rects},"effects":meta}, separators=(",",":"))+"\n")
    (ASSETS/"sources.json").write_text(json.dumps({"source":"https://github.com/zaffre001/8way-pixel-effects","commit":COMMIT,"license":"CC0-1.0","atlasSha256":digest,"sheets":hashes},indent=2)+"\n")
    (ASSETS/"LICENSE").write_bytes((sheets/"LICENSE").read_bytes())
    print(f"{len(meta)} effects, {len(frames)} nonempty frames, {width}x{height}, {width*height*4/2**20:.1f} MiB RGBA")

if __name__=="__main__":main()
