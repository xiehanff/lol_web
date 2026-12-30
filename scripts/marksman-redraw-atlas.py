"""Register newly-authored marksman sprite sheets to a fixed game pivot.

The bottom of the feet is the gameplay ground plane; the hand/gun extension
must not recenter an otherwise stationary body. Keep full sprites and alpha.
Run from any cwd: python3 scripts/marksman-redraw-atlas.py ashe
"""
from pathlib import Path
from statistics import median
import argparse
import json
from PIL import Image, ImageChops, ImageFilter

ROOT = Path(__file__).resolve().parents[1]
CELL = 64
BASE_SHEETS = ("combat", "walk", "skills")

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
    for group in groups:
        if group is not main:
            if len(group)<max(64,len(main)*.012):continue
            xs=[i%w for i in group];ys=[i//w for i in group]
            if min(xs)<2 or max(xs)>w-3 or min(ys)<2 or max(ys)>h-3:continue
        for i in group:core[i]=255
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
            top = round(row*h/4)
            tile = image.crop((round(col*w/4), top,
                               round((col+1)*w/4), round((row+1)*h/4)))
            tile = isolate(tile)
            mask = tile.getchannel("A").point(lambda a: 255 if a>=96 else 0)
            bounds = mask.getbbox()
            if bounds is None or mask.histogram()[255] < 1000:
                raise ValueError(f"{path} missing row {row}, col {col}")
            if (bounds[0] == 0 or bounds[1] == 0 or bounds[2] == tile.width or bounds[3] == tile.height):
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


def build(hero,src,out):
    global CELL
    CELL=80 if hero=="ashe" else 64
    feet=round(CELL*.921875)
    sheets=BASE_SHEETS+("extra-rocket-walk",) if hero=="jinx" else BASE_SHEETS
    loaded = [cells(src/f"{n}.png") for n in sheets]
    # One body scale per source drawing, with separate broad-weapon margin.
    # Each row is independent source art: never mirror a lateral muzzle.
    heights = [median(f.height for f in frames) for frames in loaded]
    scales = [51/height for height in heights]
    detail = Image.new("RGBA",(CELL*4*len(sheets)*4,CELL*4*4))
    qa = []
    for group,frames in enumerate(loaded):
        scale = scales[group]
        # Make sure all wide shots fit the fixed atlas, without clipping.
        for i,f in enumerate(frames):
            row,col=divmod(i,4)
            x=body_center(f)
            extent=max(x, f.width-x)
            scale=min(scale,(CELL/2-1)/extent,(feet-.5)/f.height)
        for i,f in enumerate(frames):
            row,col = divmod(i,4)
            w,h=round(f.width*scale*4),round(f.height*scale*4)
            x=round(CELL*2 - body_center(f)*scale*4)
            y=round(feet*4-h)
            if min(x,y)<0 or x+w>CELL*4 or y+h>CELL*4:
                raise ValueError(f"{sheets[group]} {row}/{col} off-canvas {(x,y,w,h)}")
            detail.alpha_composite(f.resize((w,h),Image.Resampling.LANCZOS),((group*4+col)*CELL*4+x,row*CELL*4+y))
            qa.append(dict(sheet=sheets[group],row=row,column=col,rect=[x,y,w,h],sourceSize=list(f.size)))
    # Dedicated rear/front patches if generated after inspecting whole sheets.
    # Explicit source metadata for each independently authored corrected pose.
    corrections=src/"corrections.json"
    if corrections.exists():
        for rule in json.loads(corrections.read_text()):
            im=Image.open(src/rule["file"]).convert("RGBA")
            count=rule["cells"]
            rows=rule.get("rows",1)
            for item in rule["frames"]:
                i,row,col=item["source"],item["row"],item["column"]
                rr,cc=divmod(i,count)
                f=isolate(im.crop((round(cc*im.width/count),round(rr*im.height/rows),round((cc+1)*im.width/count),round((rr+1)*im.height/rows))))
                bounds=f.getchannel("A").point(lambda a:255 if a>=96 else 0).getbbox()
                if not bounds:raise ValueError("no correction art")
                f=f.crop(bounds)
                body_height=item.get("bodyHeight",f.height)
                scale=min(51/body_height,(feet-.5)/f.height,(CELL/2-1)/max(body_center(f),f.width-body_center(f)))
                w,h=round(f.width*scale*4),round(f.height*scale*4)
                x=round(CELL*2-body_center(f)*scale*4);y=feet*4-h
                if min(x,y)<0 or x+w>CELL*4: raise ValueError("correction outside canvas")
                detail.paste((0,0,0,0),(col*CELL*4,row*CELL*4,(col+1)*CELL*4,(row+1)*CELL*4))
                detail.alpha_composite(f.resize((w,h),Image.Resampling.LANCZOS),(col*CELL*4+x,row*CELL*4+y))
                qa.append(dict(sheet=rule["file"],row=row,column=col,rect=[x,y,w,h],sourceSize=list(f.size)))
    if out is not None:
        out.mkdir(parents=True,exist_ok=True)
        detail.save(out/"detail.webp",lossless=True,method=3)
        detail.resize((CELL*4*len(sheets)*2,CELL*4*2),Image.Resampling.LANCZOS).save(out/"atlas.png",optimize=True)
        (src/"qa.json").write_text(json.dumps({"logicalCell":CELL,"density":4,"frames":qa},separators=(",",":"))+"\n")
    return detail

if __name__=="__main__":
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument("hero",choices=("ashe","lucian","jinx"))
    parser.add_argument("--source",type=Path)
    parser.add_argument("--output",type=Path)
    args=parser.parse_args()
    build(args.hero,args.source or ROOT/"art-source"/f"{args.hero}-v2",args.output or ROOT/"client/public/art"/f"{args.hero}-v2")
