"""Build four-direction hero V2 atlas using image-authored RGBA sheets.

Usage: uv run --with pillow python scripts/build-hero-v2-sprites.py <hero>
Source folders: combat.png (idle/windup/attack/recover), walk.png (4 distinct
contact/passing poses), skills.png (Q/W/E/R), optional extra*.png sheets.
All are exact 4x4 grids, rows down/right/up/left. Each output frame is 64px.
"""
from pathlib import Path
from statistics import median
import importlib.util
import sys
import json
from PIL import Image

ROOT=Path(__file__).resolve().parents[1]
spec=importlib.util.spec_from_file_location("vi_builder",ROOT/"scripts/build-vi-v2-sprites.py")
base=importlib.util.module_from_spec(spec)
spec.loader.exec_module(base)

def build(id):
    src=ROOT/"art-source"/f"{id}-v2"
    base.SOURCE=src
    names=["combat","walk","skills"]+[p.stem for p in sorted(src.glob("extra*.png"))]
    loaded=[base.load(n) for n in names]
    atlas=Image.new("RGBA",(64*4*len(names),256))
    for group,((w,h),frames) in enumerate(loaded):
        scale=51/median(f.height for f,b in frames)
        # Wide/long weapons may require a smaller common sheet scale; reserve
        # four pixels of breathing room instead of clipping any generated pose.
        widest=max(f.width for f,b in frames)
        scale=min(scale,59/widest)
        feet=[median(frames[r*4+c][1][3] for c in range(4)) for r in range(4)]
        for i,(frame,(l,t,r,b)) in enumerate(frames):
            row,col=divmod(i,4)
            img=frame.resize((round(frame.width*scale),round(frame.height*scale)),Image.Resampling.LANCZOS)
            img.putalpha(img.getchannel('A').point(lambda a:255 if a>=128 else 0))
            x=round(32+(l-(col+.5)*w/4)*scale)
            y=round(59+(t-feet[row])*scale)
            # Bound offset, not scale: keep complete wide weapon and note any
            # root movement as a visual QA finding for the art director.
            xx=max(0,min(64-img.width,x)); yy=max(0,min(64-img.height,y))
            if x!=xx or y!=yy:print(f"QC root offset: {names[group]}/{row}/{col}: ({x},{y})->({xx},{yy})")
            if img.width>64 or img.height>64:raise ValueError(f"oversize {names[group]}/{row}/{col}")
            atlas.alpha_composite(img,((group*4+col)*64+xx,row*64+yy))
    for row in range(4):
        pixels=[atlas.crop((64*c,64*row,64*(c+1),64*(row+1))).tobytes() for c in range(4,8)]
        if len(set(pixels))!=4:raise ValueError(f"duplicate walk frames for row {row}")
    out=ROOT/"client/public/art"/f"{id}-v2";out.mkdir(parents=True,exist_ok=True)
    atlas.save(out/"atlas.png",optimize=True)
    manifest=ROOT/"client/src/heroV2Manifests"/f"{id}.json"
    if not manifest.exists():
        manifest.write_text(json.dumps({"id":id,"columns":4*len(names),"revision":"1","poses":{"idle":0,"windup":1,"attack":2,"recover":3,"walk1":4,"walk2":5,"walk3":6,"walk4":7,"castQ":8,"castW":9,"castE":10,"castR":11}},indent=2)+"\n")
    print(f"{id}: {16*len(names)} frames, {atlas.size}; inspect animation in lab")

if __name__=="__main__":
    if len(sys.argv)!=2:raise SystemExit("Usage: build-hero-v2-sprites.py <hero>")
    build(sys.argv[1])
