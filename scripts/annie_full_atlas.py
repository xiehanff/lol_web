"""Compose Annie and Tibbers from a single new model design and its pose sheets."""
from pathlib import Path
from statistics import median
from collections import deque
from functools import lru_cache
from PIL import Image,ImageFilter
ROOT=Path(__file__).resolve().parents[1]
SOURCE=ROOT/'art-source/annie-v2'


def _frames(path,cols,rows):
    sheet=Image.open(path).convert('RGBA');result=[]
    for row in range(rows):
        for col in range(cols):
            f=sheet.crop((round(col*sheet.width/cols),round(row*sheet.height/rows),round((col+1)*sheet.width/cols),round((row+1)*sheet.height/rows)))
            f=_clean(f);box=f.getchannel('A').point(lambda a:255 if a>=128 else 0).getbbox()
            if not box:raise ValueError(f'Empty {path.name}/{row}/{col}')
            result.append(f.crop(box))
    return result


def _clean(frame):
    """Ignore detached neighboring grid fragments, preserve the opaque figure and edge alpha."""
    alpha=frame.getchannel('A');w,h=frame.size;mask=bytearray(a>=128 for a in alpha.get_flattened_data());largest=[]
    for start in range(w*h):
        if not mask[start]:continue
        mask[start]=0;q=deque([start]);component=[]
        while q:
            i=q.popleft();component.append(i);x=i%w
            for j in (i-w if i>=w else -1,i+w if i+w<w*h else -1,i-1 if x else -1,i+1 if x<w-1 else -1):
                if j>=0 and mask[j]:mask[j]=0;q.append(j)
        if len(component)>len(largest):largest=component
    if not largest:raise ValueError('No character in source frame')
    keep=bytearray(w*h)
    for i in largest:keep[i]=255
    frame.putalpha(Image.composite(alpha,Image.new('L',(w,h)),Image.frombytes('L',(w,h),bytes(keep)).filter(ImageFilter.MaxFilter(3))))
    return frame


def _center(frame,rear,bear=False):
    if bear:return frame.width/2
    # Align the face, not the asymmetrical pigtails or teddy bear silhouette.
    skin=[];pix=frame.load()
    for y in range(round(frame.height*.12),round(frame.height*.43)):
        for x in range(frame.width):
            r,g,b,a=pix[x,y]
            if a>=128 and r>165 and r-g>10 and g-b>4:skin.append(x)
    if not rear and len(skin)>frame.width*frame.height*.004:return median(skin)
    mass=moment=0
    for y in range(round(frame.height*.18),round(frame.height*.52)):
        for x in range(frame.width):
            a=pix[x,y][3]
            if a>=128:mass+=a;moment+=x*a
    return moment/mass if mass else frame.width/2


def _scale(frames,cell,height):return min(height/median(f.height for f in frames),cell*.95/max(f.width for f in frames),cell*.94/max(f.height for f in frames))

def _register(frame,scale,cell,row,bear=False):
    f=frame.resize((round(frame.width*scale),round(frame.height*scale)),Image.Resampling.LANCZOS)
    x=round(cell/2-_center(f,row==2,bear));x=max(0,min(cell-f.width,x));y=round(cell*.922)-f.height
    if y<0 or f.width>cell:raise ValueError(f'Oversized Annie sprite: {f.size}')
    out=Image.new('RGBA',(cell,cell));out.alpha_composite(f,(x,y));return out


def _colors(frames,bear=False):
    dark=[];hair=[];skin=[]
    for img in frames:
        for r,g,b,a in img.get_flattened_data():
            if a<200:continue
            y=.2126*r+.7152*g+.0722*b
            if bear:
                if r>1.2*g and g>b*1.1 and r<165:dark.append(y)
                if r>165 and g>100 and g>b*1.1:hair.append(y)
            else:
                if r>g*1.05 and b>g*1.07 and b>=r*.52 and r<155:dark.append(y)
                if r>g*1.4 and r>b*1.5 and r<185:hair.append(y)
                if r>165 and r-g>10 and g-b>5 and g>90:skin.append(y)
    return [median(v) if len(v)>80 else None for v in (dark,hair,skin)]


@lru_cache(maxsize=200000)
def _color(r,g,b,a,curve):
    if not a:return r,g,b,a
    y=.2126*r+.7152*g+.0722*b
    if y==0:return r,g,b,a
    for (u,v),(x,z) in zip(curve,curve[1:]):
        if y<=x:
            q=(v+(z-v)*(y-u)/(x-u))/y
            return min(255,round(r*q)),min(255,round(g*q)),min(255,round(b*q)),a
    return r,g,b,a


def _match(frames,reference,bear=False):
    pairs=sorted((src,max(src-17,min(src+17,dst))) for src,dst in zip(_colors(frames,bear),_colors([reference],bear)) if src is not None and dst is not None)
    curve=[(0.,0.)]
    for src,dst in pairs:
        if src>curve[-1][0]+7 and dst>curve[-1][1]+4:curve.append((src,dst))
    curve=tuple(curve+[(255.,255.)])
    for frame in frames:frame.putdata([_color(*rgba,curve) for rgba in frame.get_flattened_data()])
    return frames


def build_annie_atlas(density,source=SOURCE):
    cell=64*density;atlas=Image.new('RGBA',(16*cell,4*cell));model=_frames(source/'model-lock.png',4,2)
    sheets={n:_frames(source/f'model-{n}.png',4,4) for n in ('combat','walk','skills','tibbers')}
    vertical=_frames(source/'model-vertical-spells.png',4,2)
    for row in range(4):
        normal=model[row];bear=model[4+row]
        n=_register(normal,_scale([normal],cell,51*density),cell,row)
        b=_register(bear,_scale([bear],cell,51*density),cell,row,True)
        atlas.paste(n,(0,row*cell));atlas.paste(b,(12*cell,row*cell))
        for name,positions in [('combat',(1,2,3)),('walk',(4,5,6,7)),('skills',(8,9,10,11)),('tibbers',(13,14,15))]:
            source_frames=sheets[name][row*4:(row+1)*4];scale=_scale(source_frames,cell,51*density)
            registered=[_register(f,scale,cell,row,name=='tibbers') for f in source_frames]
            graded=_match(registered,b if name=='tibbers' else n,name=='tibbers')
            # Combat generated columns 0..2 windup/fire/recover; bear cols
            # 1..3 left contact/right contact/claw, idle from locked model.
            if name=='tibbers':graded=graded[1:]
            for col,f in zip(positions,graded):atlas.paste(f,(col*cell,row*cell))
        if row in (0,2):
            authored=vertical[(row//2)*4:(row//2+1)*4]
            # The rear firing hand extends above the hair. Use the standing
            # windup height to keep body scale rather than shrinking the whole
            # character just because a hand is extended.
            scale=min(51*density/authored[0].height,cell*.95/max(f.width for f in authored),cell*.90/max(f.height for f in authored))
            ready,fire,recover,strong=_match([_register(f,scale,cell,row) for f in authored],n)
            for col,f in ((1,ready),(2,fire),(3,recover),(8,fire),(9,strong)):
                atlas.paste(f,(col*cell,row*cell))
    return atlas
