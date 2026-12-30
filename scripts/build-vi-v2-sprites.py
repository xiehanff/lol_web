"""Build four-direction 64px logical atlas at 2x density from three supplied image-generated sheets.

Requires Pillow only. Pixel grid, common source scale, and fixed row foot anchors
are intentional. Connected alpha ownership handles art crossing a grid line.
"""
from pathlib import Path
from statistics import median
from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
SOURCE = ROOT / "art-source/vi-v2"
OUT = ROOT / "client/public/art/vi-v2"
CELL = 64
DENSITY = 2
DIRECTIONS = ("down", "right", "up", "left")
POSES = (("idle", "legacyWalk1", "legacyWalk3", "attack"), ("charge", "dashQ", "castE", "dashR"), ("walk1", "walk2", "walk3", "walk4"))

def components(im,rows=4,cols=4):
    """Assign connected opaque regions to their nearest sheet cell."""
    w, h = im.size
    mask = bytearray(im.getchannel("A").point(lambda a: 1 if a >= 128 else 0).tobytes())
    groups = [[] for _ in range(rows*cols)]
    for i, pixel in enumerate(mask):
        if not pixel:
            continue
        stack = [i]
        mask[i] = 0
        points = []
        while stack:
            p = stack.pop()
            x, y = p % w, p // w
            points.append((x, y))
            for n in (p-1 if x else -1, p+1 if x+1<w else -1,
                      p-w if y else -1, p+w if y+1<h else -1):
                if n >= 0 and mask[n]:
                    mask[n] = 0
                    stack.append(n)
        if len(points) < 12:
            continue
        cx = sum(x for x, y in points)/len(points)
        cy = sum(y for x, y in points)/len(points)
        c, r = min(cols-1, int(cx*cols/w)), min(rows-1, int(cy*rows/h))
        groups[r*cols+c].extend(points)
    return groups

def load(name,rows=4,cols=4):
    im = Image.open(SOURCE/f"{name}.png").convert("RGBA")
    groups = components(im,rows,cols)
    frames = []
    for i, coords in enumerate(groups):
        if len(coords) < 1000:
            raise ValueError(f"{name} cell {i} missing subject: {len(coords)} px")
        left, top = min(x for x,y in coords), min(y for x,y in coords)
        right, bottom = max(x for x,y in coords)+1, max(y for x,y in coords)+1
        frame = Image.new("RGBA", (right-left, bottom-top))
        pix = frame.load()
        src = im.load()
        for x,y in coords:
            r,g,b,_ = src[x,y]
            pix[x-left,y-top] = r,g,b,255
        frames.append((frame,(left,top,right,bottom)))
    return im.size, frames

def build(density=DENSITY,detail=False):
    loaded = [load(name) for name in ("base","actions","walk")]
    heights = [f.height for f,b in loaded[0][1]]
    scale = 51 / median(heights)
    # Both source sheets share one camera/scale. Fixed root for each row,
    # preserving intentional crouch and uppercut extent rather than filling cell.
    atlas = Image.new("RGBA",(CELL*12*density,CELL*4*density))
    for group, ((w,h),frames) in enumerate(loaded):
        # Gait sheet may have a different raw pixel scale: preserve one
        # scale for all 16 walk frames, matched to the accepted master height.
        sheet_scale = 51 / median(f.height for f,b in frames) if group == 2 else scale
        row_feet = [median(frames[r*4+c][1][3] for c in range(4)) for r in range(4)]
        for i,(frame,(l,t,r,b)) in enumerate(frames):
            row,col = divmod(i,4)
            width,height = round(frame.width*sheet_scale),round(frame.height*sheet_scale)
            target = frame.resize((width*density,height*density),Image.Resampling.LANCZOS)
            x = round(32+(l-(col+.5)*w/4)*sheet_scale)
            y = round(59+(t-row_feet[row])*sheet_scale)
            if x<0 or y<0 or x+width>CELL or y+height>CELL:
                raise ValueError(f"{group}/{row}/{col} exceeds fixed canvas: {x},{y},{target.size}")
            atlas.alpha_composite(target,(((group*4+col)*CELL+x)*density,(row*CELL+y)*density))
    OUT.mkdir(parents=True,exist_ok=True)
    if detail: atlas.save(OUT/"detail.webp",lossless=True,method=3)
    else: atlas.save(OUT/"atlas.png",optimize=True)
    print(f"48 frames | {CELL}px | {atlas.size} | scale={scale:.4f}")

if __name__ == "__main__":
    build()
