"""Build the independently reauthored Xin Zhao 96px atlas at native 4x.
Usage: uv run --with pillow python scripts/build-xinzhao-atlas.py
Optional source and output directory arguments support isolated validation.
"""
from pathlib import Path
from collections import deque
from statistics import median
import sys
from PIL import Image
ROOT=Path(__file__).resolve().parents[1]
CELL=384
FOOT=354

def load(source, rows=4, cols=4):
    image = Image.open(source).convert("RGBA")
    w, h = image.size
    mask = bytearray(image.getchannel("A").point(lambda a: int(a >= 128)).tobytes())
    groups = [[] for _ in range(rows*cols)]
    for i, pixel in enumerate(mask):
        if not pixel:
            continue
        queue = deque([i]); mask[i] = 0; points = []
        while queue:
            p = queue.pop(); x, y = p % w, p // w
            points.append((x, y))
            for n in (p-1 if x else -1, p+1 if x+1<w else -1, p-w if y else -1, p+w if y+1<h else -1):
                if n >= 0 and mask[n]:
                    mask[n] = 0; queue.append(n)
        if len(points) < 16:
            continue
        x = sum(x for x,y in points)/len(points)
        y = sum(y for x,y in points)/len(points)
        groups[min(rows-1,int(y*rows/h))*cols+min(cols-1,int(x*cols/w))].extend(points)
    frames = []
    for i, points in enumerate(groups):
        assert len(points) > 1000, f"{source.name} {i} missing sprite"
        l=min(x for x,y in points); t=min(y for x,y in points)
        r=max(x for x,y in points)+1; b=max(y for x,y in points)+1
        frame=Image.new("RGBA",(r-l,b-t)); pix=frame.load(); src=image.load()
        for x,y in points:
            red,green,blue,_ =src[x,y]
            # Isolated bright red fringe from the generator is outside the
            # character's muted olive / charcoal / steel palette.
            if red > 205 and green < 85 and blue < 85:
                continue
            pix[x-l,y-t]=(red,green,blue,255)
        frames.append((frame,(l,t,r,b)))
    return image.size,frames

def build(source,out):
    atlas=Image.new("RGBA",(CELL*12,CELL*4))
    sheets=[load(source/(name+".png")) for name in ("combat","walk","skills")]
    ref_size=sheets[0][0][0]/4
    scale=216/median(sheets[0][1][i][0].height for i in (0,4,8,12))
    def place(frame,bbox,row,col,s,x_center,feet,adjust=0):
        l,t,r,b=bbox
        width,height=round(frame.width*s),round(frame.height*s)
        assert width<CELL-10 and height<FOOT-5,(row,col,width,height)
        image=frame.resize((width,height),Image.Resampling.LANCZOS)
        x=round(CELL/2+(l-x_center)*s)+adjust
        y=round(FOOT+(t-feet)*s)
        x=max(5,min(CELL-width-5,x));y=max(5,min(CELL-height-5,y))
        atlas.paste((0,0,0,0),(col*CELL,row*CELL,(col+1)*CELL,(row+1)*CELL))
        atlas.alpha_composite(image,(col*CELL+x,row*CELL+y))
    for group,((w,h),frames) in enumerate(sheets):
        s=scale*ref_size/(w/4)
        feet=[median(frames[r*4+c][1][3] for c in range(4)) for r in range(4)]
        for i,(frame,bbox) in enumerate(frames):
            row,col=divmod(i,4)
            place(frame,bbox,row,col+4*group,s,(col+.5)*w/4,feet[row])
    # Alternate leg ownership explicitly using the second, same-character
    # walk source. The continuous spear and chest guard still match the
    # normal stance; no previous art assets are composited.
    size,frames=load(source/"walk-opposite.png",rows=4,cols=2)
    for row in range(4):
        for i,(frame,bbox) in enumerate(frames[row*2:row*2+2]):
            # Preserve cell 1 and 3 contact poses, use these opposite soles
            # for the passing poses (columns 5 and 7).
            s=216/median(frames[row*2+j][0].height for j in range(2))
            place(frame,bbox,row,(5+2*i if row in (0,2) else 6+i),s,(i+.5)*size[0]/2,bbox[3])
    # Dedicated recover source, all four directions with one visible spear.
    size,frames=load(source/"recover.png",rows=1,cols=4)
    for row,(frame,bbox) in enumerate(frames):
        s=216/median(fr.height for fr,_ in frames)
        place(frame,bbox,row,3,s,(row+.5)*size[0]/4,bbox[3])
    # Q and W-thrust reuse the ordinary attack pose engine mapping. Replace
    # the front and rear attack with independently authored axial thrusts.
    size,frames=load(source/"vertical-thrusts.png",rows=1,cols=2)
    for i,(frame,bbox) in enumerate(frames):
        row=(0,2)[i]
        body_h=frame.height if row==0 else frame.height*.83
        s=216/body_h
        place(frame,bbox,row,2,s,(i+.5)*size[0]/2,bbox[3])
    for row in range(4):
        frames=[atlas.crop((col*CELL,row*CELL,(col+1)*CELL,(row+1)*CELL)) for col in range(12)]
        assert len(set(f.tobytes() for f in frames[4:8]))==4,"four walk frames required"
        assert all(f.getbbox() and min(f.getbbox()[0],f.getbbox()[1])>0 and max(f.getbbox()[2],f.getbbox()[3])<CELL for f in frames)
    if out is not None:
        out.mkdir(parents=True,exist_ok=True)
        atlas.save(out/"detail.webp",lossless=True,method=4)
        atlas.resize((CELL*6,CELL*2),Image.Resampling.LANCZOS).save(out/"atlas.png",optimize=True)
        print("Xin Zhao: 48 new registered frames, 384px cell, logical 96")
    return atlas

if __name__=="__main__":
    build(Path(sys.argv[1]) if len(sys.argv)>1 else ROOT/"art-source/xinzhao-v2",Path(sys.argv[2]) if len(sys.argv)>2 else ROOT/"client/public/art/xinzhao-v2")
