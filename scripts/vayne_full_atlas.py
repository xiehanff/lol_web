"""Build all Vayne normal and ultimate poses from one locked model reference.

The source sheets share costume and identity. Runtime art preserves authored
silhouettes, keeps feet on a common plane, and registers upper-body mass so a
large weapon or rolling cape cannot recenter standing and shooting poses.
"""
from pathlib import Path
from statistics import median
from PIL import Image, ImageFilter
from collections import deque
from functools import lru_cache

ROOT=Path(__file__).resolve().parents[1]
SOURCE=ROOT/'art-source/vayne-v2'


def _frames(path,columns,rows):
    sheet=Image.open(path).convert('RGBA')
    out=[]
    for r in range(rows):
        for c in range(columns):
            box=(round(c*sheet.width/columns),round(r*sheet.height/rows),
                 round((c+1)*sheet.width/columns),round((r+1)*sheet.height/rows))
            cell=sheet.crop(box)
            cell=_isolate_character(cell)
            bbox=cell.getchannel('A').point(lambda a:255 if a>=128 else 0).getbbox()
            if not bbox:
                raise ValueError(f'{path.name}: empty cell {r}/{c}')
            # A faint anti-alias pixel in a gutter cannot determine body scale.
            out.append(cell.crop(bbox))
    return out


def _isolate_character(frame):
    """Remove tiny disconnected gutter fragments without cutting weapon art.

    The actual contiguous opaque silhouette is the reference; a 1px dilation
    retains antialias edge alpha. Legitimate detached small pieces can remain
    when close to the main silhouette, but fragments from adjacent grid cells
    must not expand the bounds or flash at the edge of unrelated poses.
    """
    alpha=frame.getchannel('A')
    w,h=frame.size
    opaque=bytearray(1 if a>=128 else 0 for a in alpha.get_flattened_data())
    largest=[]
    for start in range(w*h):
        if not opaque[start]:continue
        opaque[start]=0;queue=deque([start]);component=[]
        while queue:
            q=queue.popleft();component.append(q);x=q%w
            for neighbor in (q-w if q>=w else -1,q+w if q+w<w*h else -1,q-1 if x else -1,q+1 if x<w-1 else -1):
                if neighbor>=0 and opaque[neighbor]:opaque[neighbor]=0;queue.append(neighbor)
        if len(component)>len(largest):largest=component
    if not largest:raise ValueError('No opaque character in source grid cell')
    mask=bytearray(w*h)
    for q in largest:mask[q]=255
    keep=Image.frombytes('L',(w,h),bytes(mask)).filter(ImageFilter.MaxFilter(3))
    # Preserve original edge pixels, excluding distant neighboring-cell chips.
    frame.putalpha(Image.composite(alpha,Image.new('L',(w,h)),keep))
    return frame

def _upper_center(frame,rear=False):
    # Face (not asymmetric ponytail) is the consistent body landmark. For
    # rear poses where the face is hidden, register upper torso mass.
    pix=frame.load();skin=[]
    for y in range(round(frame.height*.08),round(frame.height*.40)):
        for x in range(frame.width):
            r,g,b,a=pix[x,y]
            if a>=128 and r>150 and r>g+14 and g>b+8:skin.append(x)
    if not rear and len(skin)>frame.width*frame.height*.003:
        return median(skin)
    alpha=frame.getchannel('A');total=moment=0
    for y in range(round(frame.height*.30),round(frame.height*.50)):
        for x in range(frame.width):
            a=alpha.getpixel((x,y))
            if a>=128:total+=a;moment+=a*x
    return moment/total if total else frame.width/2


def _fit_row(frames,cell,target_height,reference='standing'):
    if reference=='roll':
        height=frames[3].height  # activation is upright/crouched, rolls are compact.
    else:
        height=median(f.height for f in frames)
    return min(target_height/height,cell*.96/max(f.width for f in frames),cell*.92/max(f.height for f in frames))


def _registered(frame,cell,scale,roll=False,rear=False):
    f=frame.resize((round(frame.width*scale),round(frame.height*scale)),Image.Resampling.LANCZOS)
    x=round(cell/2-(f.width/2 if roll else _upper_center(f,rear)))
    x=max(0,min(cell-f.width,x))
    y=round(cell*.922)-f.height
    if y<0 or f.width>cell:
        raise ValueError(f'Pose outside cell {f.size}')
    result=Image.new('RGBA',(cell,cell));result.alpha_composite(f,(x,y))
    return result


def _palette_samples(frames):
    """Median wine cloth, steel and skin from the authored opaque pixels."""
    cloth=[];steel=[];skin=[]
    for frame in frames:
        for r,g,b,a in frame.get_flattened_data():
            if a<200:continue
            y=.2126*r+.7152*g+.0722*b
            if 1.3*g<r and r>1.2*b and r<125:cloth.append(y)
            if max(r,g,b)-min(r,g,b)<45 and min(r,g,b)>55 and max(r,g,b)<160:steel.append(y)
            if r>150 and r>g+14 and g>b+8:skin.append(y)
    return [median(x) if len(x)>100 else None for x in (cloth,steel,skin)]


@lru_cache(maxsize=300_000)
def _grade(r,g,b,a,curve):
    if not a:return r,g,b,a
    y=.2126*r+.7152*g+.0722*b
    if y==0:return r,g,b,a
    for (u,v),(x,z) in zip(curve,curve[1:]):
        if y<=x:
            scale=(v+(z-v)*(y-u)/(x-u))/y
            return min(255,round(r*scale)),min(255,round(g*scale)),min(255,round(b*scale)),a
    return r,g,b,a


def _match_palette(frames,reference):
    """A shared per-direction sheet curve; no flickering per-frame grading."""
    before=_palette_samples(frames);target=_palette_samples([reference]);curve=[(0.,0.)]
    for src,dst in zip(before,target):
        if src is None or dst is None:continue
        # Keep the curve monotone and limit the correction to modest lighting.
        dst=max(src-20,min(src+20,dst))
        if src>curve[-1][0]+8 and dst>curve[-1][1]+5:curve.append((src,dst))
    curve.append((255.,255.));curve=tuple(curve)
    for frame in frames:frame.putdata([_grade(*rgba,curve) for rgba in frame.get_flattened_data()])
    return frames

def build_vayne_atlas(density,source=SOURCE):
    cell=64*density
    atlas=Image.new('RGBA',(cell*32,cell*4))
    model=_frames(source/'model-lock.png',4,2)
    for form,offset,height in (('normal',0,51*density),('ultimate',16,46*density)):
        combat=_frames(source/f'model-{form}-combat.png',4,4)
        walk=_frames(source/f'model-{form}-walk.png',4,4)
        roll=_frames(source/f'model-{form}-roll.png',4,4)
        for row in range(4):
            stand=model[(offset//16)*4+row]
            stand_frame=_registered(stand,cell,_fit_row([stand],cell,height),rear=row==2)
            reference=_registered(model[row],cell,_fit_row([model[row]],cell,51*density),rear=row==2)
            if offset:stand_frame=_match_palette([stand_frame],reference)[0]
            atlas.paste(stand_frame,(offset*cell,row*cell))
            posed={}
            for name,sheet in (('combat',combat),('walk',walk),('roll',roll)):
                group=sheet[row*4:(row+1)*4]
                scale=_fit_row(group,cell,height,reference=name)
                registered=[_registered(frame,cell,scale,roll=name=='roll' and i<3,rear=row==2)
                            for i,frame in enumerate(group)]
                posed[name]=_match_palette(registered,reference)
            # Combat: windup / attack / recover / braced E; walk: 4 contacts;
            # Roll: entry / tuck / exit / R activation. W is passive, so it
            # deliberately uses ready posture; empowered attack uses braced shot.
            c,w,r=posed['combat'],posed['walk'],posed['roll']
            mapped={1:c[0],2:c[1],3:c[2],4:w[0],5:w[1],6:w[2],7:w[3],
                    8:r[1],9:c[0],10:c[3],11:r[3],12:r[0],13:r[1],14:r[2],15:c[3]}
            for col,frame in mapped.items():
                atlas.paste(frame,((col+offset)*cell,row*cell))
    return atlas
