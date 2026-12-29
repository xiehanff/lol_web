"""Build four-direction hero V2 atlas using image-authored RGBA sheets.

Usage: uv run --with pillow python scripts/build-hero-v2-sprites.py <hero>
Source folders: combat.png (idle/windup/attack/recover), walk.png (4 distinct
contact/passing poses), skills.png (Q/W/E/R), optional extra*.png sheets.
All are exact 4x4 grids, rows down/right/up/left. Logical frame sizes are 64/80/96px, exported at 2x density.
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

DENSITY=base.DENSITY

def build(id,cell=64,height=51,density=DENSITY,detail=False):
    src=ROOT/"art-source"/f"{id}-v2"
    base.SOURCE=src
    names=["combat","walk","skills"]+[p.stem for p in sorted(src.glob("extra*.png"))]
    loaded=[base.load(n) for n in names]
    common_height=min(height,min((cell-5)*median(f.height for f,b in frames)/max(f.width for f,b in frames) for _,frames in loaded))
    atlas=Image.new("RGBA",(cell*density*4*len(names),cell*density*4))
    for group,((w,h),frames) in enumerate(loaded):
        scale=(height if cell==64 else common_height)/median(f.height for f,b in frames)
        # Wide/long weapons may require a smaller common sheet scale; reserve
        # four pixels of breathing room instead of clipping any generated pose.
        widest=max(f.width for f,b in frames)
        scale=min(scale,(cell-5)/widest)
        feet=[median(frames[r*4+c][1][3] for c in range(4)) for r in range(4)]
        for i,(frame,(l,t,r,b)) in enumerate(frames):
            row,col=divmod(i,4)
            width,height_px=round(frame.width*scale),round(frame.height*scale)
            # Resample the original drawing, not the old low-resolution atlas.
            img=frame.resize((width*density,height_px*density),Image.Resampling.LANCZOS)
            x=round(cell/2+(l-(col+.5)*w/4)*scale)
            y=round(cell*.921875+(t-feet[row])*scale)
            # Bound offset, not scale: keep complete wide weapon and note any
            # root movement as a visual QA finding for the art director.
            xx=max(0,min(cell-width,x)); yy=max(0,min(cell-height_px,y))
            if x!=xx or y!=yy:print(f"QC root offset: {names[group]}/{row}/{col}: ({x},{y})->({xx},{yy})")
            if width>cell or height_px>cell:raise ValueError(f"oversize {names[group]}/{row}/{col}")
            atlas.alpha_composite(img,(((group*4+col)*cell+xx)*density,(row*cell+yy)*density))
    native=cell*density
    for row in range(4):
        pixels=[atlas.crop((native*c,native*row,native*(c+1),native*(row+1))).tobytes() for c in range(4,8)]
        if len(set(pixels))!=4:raise ValueError(f"duplicate walk frames for row {row}")
    out=ROOT/"client/public/art"/f"{id}-v2";out.mkdir(parents=True,exist_ok=True)
    if detail:
        from sprite_atlas_corrections import correct_gait
        correct_gait(id,atlas)
        atlas.save(out/"detail.webp",lossless=True,method=3)
    else:
        atlas.save(out/"atlas.png",optimize=True)
    manifest=ROOT/"client/src/heroV2Manifests"/f"{id}.json"
    if not manifest.exists():
        manifest.write_text(json.dumps({"id":id,"columns":4*len(names),"cellSize":cell,"revision":"1","poses":{"idle":0,"windup":1,"attack":2,"recover":3,"walk1":4,"walk2":5,"walk3":6,"walk4":7,"castQ":8,"castW":9,"castE":10,"castR":11}},indent=2)+"\n")
    print(f"{id}: {16*len(names)} frames, {atlas.size}, common authored height {common_height:.2f}; inspect animation in lab")

if __name__=="__main__":
    if len(sys.argv) not in (2,3,4):raise SystemExit("Usage: build-hero-v2-sprites.py <hero> [cell size] [target height]")
    cell=int(sys.argv[2]) if len(sys.argv)>=3 else 64
    if cell not in (64,80,96):raise ValueError("cell must be 64, 80, or 96")
    build(sys.argv[1],cell,int(sys.argv[3]) if len(sys.argv)==4 else 51)
