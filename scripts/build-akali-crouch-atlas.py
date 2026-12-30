"""Register the image-authored Akali crouch sources as the original 16×4 atlas.

Usage: uv run --with pillow python scripts/build-akali-crouch-atlas.py
Optional arguments: SOURCE_DIR OUTPUT_DIR. No shared artist registry is modified.
"""
from pathlib import Path
from collections import deque
from statistics import median
import sys
from PIL import Image, ImageOps

ROOT = Path(__file__).resolve().parents[1]
CELL = 256
FOOT = 236
NAMES = ("combat", "walk", "skills")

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
            if red > 120 and red > 1.8*green and red > 1.8*blue:
                continue
            pix[x-l,y-t]=(red,green,blue,255)
        frames.append((frame,(l,t,r,b)))
    return image.size,frames

def passive(frame, row, col):
    """A deterministic jade temper on the metal edges; preserve normal stance."""
    result=frame.copy(); pixels=result.load()
    # The silver blades occupy the outer edges of the low guard silhouette.
    # White hand wrapping stays warm (higher red than blue).
    w,h=result.size
    for y in range(h):
        for x in range(w):
            r,g,b,a=pixels[x,y]
            if not a or not (x<w*.31 or x>w*.69 or y>h*.79) or y<h*.31:
                continue
            if b>=r-4 and b>=g-5 and min(r,g,b)>76 and max(r,g,b)-min(r,g,b)<68:
                pixels[x,y]=(round(r*.43),min(255,round(g*.92+28)),min(255,round(b*.63+31)),a)
    return result

def build(source, out):
    loaded=[load(source/f"crouch-{name}.png") for name in NAMES]
    # Match the same head/body pixel scale across all three sheets. Sources
    # are normalized by sheet cell size, not by frame bounding-box height:
    # the stance stays low and natural passing step bob is preserved.
    reference=loaded[0][0][0]/4
    refined=load(source/"crouch-walk-refined.png")
    throw_size,throw_frames=load(source/"crouch-throw.png",rows=1)
    # Authored first and third down contacts alternate knees most clearly.
    # Corrected other directions keep the weapons continuously in their hands.
    for i in range(4,16): loaded[1][1][i]=refined[1][i]
    factors=[reference/(size[0]/4) for size,_ in loaded]
    widest=max(frame.width*factors[g] for g,(_,frames) in enumerate(loaded) for frame,_ in frames)
    tallest=max(frame.height*factors[g] for g,(_,frames) in enumerate(loaded) for frame,_ in frames)
    scale=min((CELL-16)/widest,(FOOT-10)/tallest,.91)
    atlas=Image.new("RGBA",(CELL*16,CELL*4))
    for g,((w,h),frames) in enumerate(loaded):
        s=scale*factors[g]
        feet=[median(frames[r*4+c][1][3] for c in range(4)) for r in range(4)]
        for i,(frame,(l,t,r,b)) in enumerate(frames):
            row,col=divmod(i,4)
            iw,ih=round(frame.width*s),round(frame.height*s)
            img=frame.resize((iw,ih),Image.Resampling.LANCZOS)
            x=round(CELL/2+(l-(col+.5)*w/4)*s)
            y=round(FOOT+(t-feet[row])*s)
            x=max(5,min(CELL-iw-5,x)); y=max(5,min(CELL-ih-5,y))
            # Rear-facing action sheet was drawn with mirrored hand ownership.
            # Mirror only that direction so left kunai and right kama stay consistent.
            if g==2 and row==2: img=ImageOps.mirror(img); x=CELL-x-iw
            atlas.alpha_composite(img,((g*4+col)*CELL+x,row*CELL+y))
            if g==0:
                p=passive(frame,row,col).resize((iw,ih),Image.Resampling.LANCZOS)
                atlas.alpha_composite(p,((12+col)*CELL+x,row*CELL+y))
    # Four E casts re-authored together; align the shoes (not the lowered
    # kunai, which continues beyond the front feet). Exact root/foot mapping
    # is retained in these source-pixel values.
    e_scale=scale*reference/(throw_size[0]/4)
    e_feet=(550,557,565,553)
    for row,(frame,(l,t,r,b)) in enumerate(throw_frames):
        iw,ih=round(frame.width*e_scale),round(frame.height*e_scale)
        img=frame.resize((iw,ih),Image.Resampling.LANCZOS)
        x=round(CELL/2+(l-(row+.5)*throw_size[0]/4)*e_scale)
        y=round(FOOT+(t-e_feet[row])*e_scale)
        x=max(5,min(CELL-iw-5,x));y=max(5,min(CELL-ih-5,y))
        if row==2: img=ImageOps.mirror(img);x=CELL-x-iw
        atlas.paste((0,0,0,0),(10*CELL,row*CELL,11*CELL,(row+1)*CELL))
        atlas.alpha_composite(img,(10*CELL+x,row*CELL+y))
    # Chest-height foreshortened Q/E for down, and an actual straight
    # rear throw for up. Head-to-sole height remains ~190px; the raised
    # kunai in the latter is allowed above the head rather than shrinking
    # the entire character to accommodate it.
    for row,name in ((0,"crouch-down-throws"),(2,"crouch-up-throws")):
        size,frames=load(source/f"{name}.png",rows=1,cols=2)
        for i,(frame,(l,t,r,b)) in enumerate(frames):
            # normalize to body height (rear head measured separately).
            body_h=frame.height if row==0 else frame.height*.80
            s=min(190/body_h,(CELL-10)/frame.width,(FOOT-5)/frame.height)
            iw,ih=round(frame.width*s),round(frame.height*s)
            img=frame.resize((iw,ih),Image.Resampling.LANCZOS)
            x=round(CELL/2+(l-(i+.5)*size[0]/2)*s)
            # Authored foot midpoint, measured after the common normalization.
            # Keep the same grounded body center for front and rear casts.
            x += {0:(-8,-6),2:(-7,31)}[row][i]
            y=FOOT-ih
            x=max(5,min(CELL-iw-5,x));y=max(5,y)
            col=8+2*i
            atlas.paste((0,0,0,0),(col*CELL,row*CELL,(col+1)*CELL,(row+1)*CELL))
            atlas.alpha_composite(img,(col*CELL+x,row*CELL+y))
    for row in range(4):
        frames=[atlas.crop((col*CELL,row*CELL,(col+1)*CELL,(row+1)*CELL)) for col in range(16)]
        assert len(set(f.tobytes() for f in frames[4:8]))==4, f"duplicate gait {row}"
        assert all(f.getbbox() and f.getbbox()[0]>=1 and f.getbbox()[2]<=CELL-1 for f in frames),f"clipped {row}"
        assert all(frames[c].getbbox()==frames[c+12].getbbox() for c in range(4)), "passive silhouette drift"
    if out is not None:
        out.mkdir(parents=True,exist_ok=True)
        atlas.save(out/"detail.webp",lossless=True,method=4)
        # 2× density legacy renderer fallback; same exact registered silhouette.
        atlas.resize((CELL*8,CELL*2),Image.Resampling.LANCZOS).save(out/"atlas.png",optimize=True)
        print(f"Akali: 64 frames at shared scale {scale:.4f}, logical cell 64, baseline {FOOT}/{CELL}")
    return atlas

if __name__=="__main__":
    build(Path(sys.argv[1]) if len(sys.argv)>1 else ROOT/"art-source/akali-v2",Path(sys.argv[2]) if len(sys.argv)>2 else ROOT/"client/public/art/akali-v2")
