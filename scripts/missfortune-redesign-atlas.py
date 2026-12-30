"""Register Miss Fortune's three chibi source sheets to a fixed game pivot.

The bottom of the feet is the gameplay ground plane; the hand/gun extension
must not recenter an otherwise stationary body. Keep full sprites and alpha.
Run from any cwd: python3 scripts/missfortune-redesign-atlas.py
"""
from pathlib import Path
from statistics import median
import argparse
import json
from PIL import Image, ImageChops, ImageFilter

ROOT = Path(__file__).resolve().parents[1]
CELL = 64
SHEETS = ("combat", "walk", "skills")

def isolate(tile):
    # Generator may leave nearly invisible guide lines outside characters.
    # Keep the dominant connected sprite and its local anti-aliased edge,
    # rather than allowing grid edges to affect registration or in-game alpha.
    w,h=tile.size
    alpha=tile.getchannel("A")
    bits=bytearray(alpha.point(lambda a:1 if a>=160 else 0).tobytes())
    groups=[]
    for i in range(w*h):
        if not bits[i]: continue
        stack=[i]; bits[i]=0; group=[]
        while stack:
            p=stack.pop(); group.append(p);x,y=p%w,p//w
            for n in (p-1 if x else -1,p+1 if x+1<w else -1,p-w if y else -1,p+w if y+1<h else -1):
                if n>=0 and bits[n]:
                    bits[n]=0;stack.append(n)
        groups.append(group)
    if not groups:
        raise ValueError("No opaque character component")
    main=max(groups,key=len)
    core=bytearray(w*h)
    for i in main:core[i]=255
    mask=Image.frombytes("L",(w,h),bytes(core)).filter(ImageFilter.MaxFilter(5))
    tile.putalpha(ImageChops.multiply(alpha,mask))
    return tile

def cells(path):
    image = Image.open(path).convert("RGBA")
    if image.getchannel("A").getextrema() == (255, 255):
        raise ValueError(f"Expected transparent RGBA sheet: {path}")
    w, h = image.size
    frames = []
    for row in range(4):
        for col in range(4):
            top = round(row*h/4) - (16 if path.stem=="combat" and row==2 and col==2 else 0)
            tile = image.crop((round(col*w/4), top,
                               round((col+1)*w/4), round((row+1)*h/4)))
            tile = isolate(tile)
            mask = tile.getchannel("A").point(lambda a: 255 if a>=96 else 0)
            bounds = mask.getbbox()
            if bounds is None or mask.histogram()[255] < 1000:
                raise ValueError(f"{path} missing row {row}, col {col}")
            if (bounds[0] == 0 or bounds[1] == 0 or bounds[2] == tile.width or bounds[3] == tile.height) and not (path.stem=="combat" and row==2 and col==2):
                raise ValueError(f"{path} cell touches grid edge {row}/{col}: {bounds}")
            crop = tile.crop(bounds)
            frames.append(crop)
    return frames

def body_center(frame):
    # Feet may be staggered and the dual guns may extend horizontally.
    # Focus on leg silhouette, not the overall bounding-box center.
    a = frame.getchannel("A")
    lo, hi = round(frame.height*.74), round(frame.height*.93)
    x_ranges=[]
    for y in range(lo,hi):
        points=[x for x in range(frame.width) if a.getpixel((x,y))>=96]
        if points:
            x_ranges.append((min(points)+max(points)+1)/2)
    if not x_ranges:
        raise ValueError("Missing planted leg silhouette")
    return median(x_ranges)

def build(src,out):
    loaded = [cells(src/f"{n}.png") for n in SHEETS]
    # Normalize generated drawing sheets to one consistent authored body scale.
    # The idle/attack group and walking group should have the same head height.
    heights = [median(f.height for f in frames) for frames in loaded]
    scales = [51/height for height in heights]
    detail = Image.new("RGBA",(CELL*12*4,CELL*4*4))
    qa = []
    for group,frames in enumerate(loaded):
        scale = scales[group]
        for i,f in enumerate(frames):
            row,col = divmod(i,4)
            w,h=round(f.width*scale*4),round(f.height*scale*4)
            x=round(CELL*2 - body_center(f)*scale*4)
            y=round(59*4-h)
            if min(x,y)<0 or x+w>CELL*4 or y+h>CELL*4:
                raise ValueError(f"{SHEETS[group]} {row}/{col} off-canvas {(x,y,w,h)}")
            detail.alpha_composite(f.resize((w,h),Image.Resampling.LANCZOS),((group*4+col)*CELL*4+x,row*CELL*4+y))
            qa.append(dict(sheet=SHEETS[group],row=row,column=col,rect=[x,y,w,h],sourceSize=list(f.size)))
    # The back-facing weapon is raised over the hat rather than appearing
    # at shoulder sides. Register these two individually, matching the
    # authored body from hat to feet; full extended guns stay in the frame.
    vertical=Image.open(src/"vertical-muzzles.png").convert("RGBA")
    for i,col in ((0,8),(1,11)):
        raw=vertical.crop((i*vertical.width//2,0,(i+1)*vertical.width//2,vertical.height))
        raw=isolate(raw)
        bounds=raw.getchannel("A").point(lambda a:255 if a>=96 else 0).getbbox()
        if bounds is None: raise ValueError("missing rear-facing muzzle pose")
        f=raw.crop(bounds)
        # Body height measured on this source from hat top to foot sole.
        source_body_height=round(vertical.height*.665)
        scale=min(51/source_body_height,58.5/f.height)
        w,h=round(f.width*scale*4),round(f.height*scale*4)
        x=round(CELL*2-body_center(f)*scale*4); y=59*4-h
        if min(x,y)<0 or x+w>CELL*4: raise ValueError("rear muzzle outside canvas")
        detail.paste((0,0,0,0),(col*CELL*4,2*CELL*4,(col+1)*CELL*4,3*CELL*4))
        detail.alpha_composite(f.resize((w,h),Image.Resampling.LANCZOS),(col*CELL*4+x,2*CELL*4+y))
        qa.append(dict(sheet="vertical-muzzles",row=2,column=col,rect=[x,y,w,h],sourceSize=list(f.size)))
    if out is not None:
        out.mkdir(parents=True,exist_ok=True)
        detail.save(out/"detail.webp",lossless=True,method=3)
        detail.resize((CELL*12*2,CELL*4*2),Image.Resampling.LANCZOS).save(out/"atlas.png",optimize=True)
        (src/"qa.json").write_text(json.dumps({"logicalCell":CELL,"density":4,"frames":qa},separators=(",",":"))+"\n")
    return detail

if __name__=="__main__":
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--source",type=Path,default=ROOT/"art-source/missfortune-v2")
    parser.add_argument("--output",type=Path,default=ROOT/"client/public/art/missfortune-v2")
    args=parser.parse_args()
    build(args.source,args.output)
