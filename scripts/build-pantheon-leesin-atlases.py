"""Create the fully reauthored Pantheon and Lee Sin atlases.
Usage: uv run --with pillow python scripts/build-pantheon-leesin-atlases.py <hero>
Optional source and output directories support frozen acceptance.
"""
from pathlib import Path
from collections import deque
from statistics import median
import sys
from PIL import Image
ROOT=Path(__file__).resolve().parents[1]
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
            # Alpha mask removes translucent matte without touching armor or red cloth.
            pix[x-l,y-t]=(red,green,blue,255)
        frames.append((frame,(l,t,r,b)))
    return image.size,frames


def build(hero,source,out):
    cell,target,columns=(384,232,13) if hero=="pantheon" else (256,208,16)
    foot=round(cell*.921875)
    names=("combat","walk","skills") if hero=="pantheon" else ("combat","walk","skills","recasts")
    atlas=Image.new("RGBA",(cell*columns,cell*4))
    sheets=[load(source/(name+".png")) for name in names]
    ref_size=sheets[0][0][0]/4
    scale=target/median(sheets[0][1][i][0].height for i in (0,4,8,12))
    def place(frame,bbox,row,col,s,x_center,feet,adjust=0):
        l,t,r,b=bbox
        s=min(s,(cell-12)/frame.width,(foot-8)/frame.height)
        width,height=round(frame.width*s),round(frame.height*s)
        image=frame.resize((width,height),Image.Resampling.LANCZOS)
        x=round(cell/2+(l-x_center)*s)+adjust
        y=round(foot+(t-feet)*s)
        x=max(5,min(cell-width-5,x));y=max(5,min(cell-height-5,y))
        atlas.paste((0,0,0,0),(col*cell,row*cell,(col+1)*cell,(row+1)*cell))
        atlas.alpha_composite(image,(col*cell+x,row*cell+y))
    for group,((w,h),frames) in enumerate(sheets):
        s=scale*ref_size/(w/4)
        feet=[median(frames[r*4+c][1][3] for c in range(4)) for r in range(4)]
        for i,(frame,bbox) in enumerate(frames):
            row,col=divmod(i,4)
            place(frame,bbox,row,col+4*group,s,(col+.5)*w/4,feet[row])
    if (source/"walk-opposite.png").exists():
        size,frames=load(source/"walk-opposite.png",rows=4,cols=2)
        for row in range(4):
            for i,(frame,bbox) in enumerate(frames[row*2:row*2+2]):
                s=target/median(frames[row*2+j][0].height for j in range(2))
                place(frame,bbox,row,(5+2*i if row in (0,2) else 6+i),s,(i+.5)*size[0]/2,bbox[3])
    if hero=="pantheon":
        # Four W leaps from one new sheet, one spear and one shield.
        size,frames=load(source/"shield-leap.png",rows=1,cols=4)
        leap_scale=target/median(frame.height for frame,_ in frames)
        for row,(frame,bbox) in enumerate(frames):
            place(frame,bbox,row,9,leap_scale,(row+.5)*size[0]/4,bbox[3])
        # All source art is from this new set. The third combat cell supplies
        # the two horizontal strikes; new vertical art supplies down/up.
        for r in range(4):
            atlas.alpha_composite(atlas.crop((2*cell,r*cell,3*cell,(r+1)*cell)),(12*cell,r*cell))
        size,frames=load(source/"vertical-q-e.png",rows=1,cols=4)
        for i,(frame,bbox) in enumerate(frames):
            row=(0,2,0,2)[i]
            col=12 if i<2 else 10
            # Front+rear Q uses actual upright weapon which can extend above
            # the helmet: preserve body height rather than shrinking all poses.
            s=target/(frame.height*(.89 if row==2 and col==12 else 1))
            place(frame,bbox,row,col,s,(i+.5)*size[0]/4,bbox[3])
            if col==12:
                cell_image=atlas.crop((12*cell,row*cell,13*cell,(row+1)*cell))
                atlas.paste(cell_image,(2*cell,row*cell))
    elif (source/"vertical-kicks.png").exists():
        size,frames=load(source/"vertical-kicks.png",rows=1,cols=4)
        for i,(frame,bbox) in enumerate(frames):
            row=(0,2,0,2)[i];col=11 if i<2 else 12
            s=target/(frame.height*(.90 if col==12 else 1))
            place(frame,bbox,row,col,s,(i+.5)*size[0]/4,bbox[3])
    for row in range(4):
        frames=[atlas.crop((col*cell,row*cell,(col+1)*cell,(row+1)*cell)) for col in range(columns)]
        assert len(set(f.tobytes() for f in frames[4:8]))==4,f"four unique walk frames {row}"
        assert all(f.getbbox() and min(f.getbbox()[0],f.getbbox()[1])>0 and max(f.getbbox()[2],f.getbbox()[3])<cell for f in frames)
    if out is not None:
        out.mkdir(parents=True,exist_ok=True)
        atlas.save(out/"detail.webp",lossless=True,method=4)
        atlas.resize((cell*columns//2,cell*2),Image.Resampling.LANCZOS).save(out/"atlas.png",optimize=True)
        print(f"{hero}: {columns*4} new directional frames, {cell}px registered detail cells")
    return atlas

if __name__=="__main__":
    hero=sys.argv[1]
    assert hero in ("pantheon","leesin")
    source=Path(sys.argv[2]) if len(sys.argv)>2 else ROOT/"art-source"/f"{hero}-v2"
    out=Path(sys.argv[3]) if len(sys.argv)>3 else ROOT/"client/public/art"/f"{hero}-v2"
    build(hero,source,out)
