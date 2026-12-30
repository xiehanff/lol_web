"""Register full same-design Lux sheets on a stable body/foot axis."""
from PIL import Image
from statistics import median

def body_center(frame):
    w,h=frame.size;p=frame.load();centers=[]
    for y in range(round(h*.74),round(h*.94)):
        # White-gold boot and lower dark skirt contour; cape and staff are
        # above these rows, never allowed to shift the actor anchor.
        xs=[x for x in range(w) if p[x,y][3]>=128]
        if xs:centers.append((min(xs)+max(xs))/2)
    if not centers:raise ValueError('missing Lux foot registration')
    return median(centers)

def load_left_walk(base,path):
    """Four equal-width, full-body frames authored as one transparent row."""
    image=Image.open(path).convert('RGBA')
    w,h=image.size
    # Reuse connected alpha ownership and opaque threshold of the base loader.
    padded=Image.new('RGBA',(w,h*4))
    padded.alpha_composite(image,(0,3*h))
    out=[]
    for points in base.components(padded)[12:]:
        if len(points)<1000:raise ValueError('missing left-facing Lux walk pose')
        l,t,r,b=min(x for x,y in points),min(y for x,y in points),max(x for x,y in points)+1,max(y for x,y in points)+1
        frame=Image.new('RGBA',(r-l,b-t));src=padded.load();dst=frame.load()
        for x,y in points:
            red,green,blue,_=src[x,y]
            dst[x-l,y-t]=red,green,blue,255
        out.append(frame)
    return out

def build(base,source,density):
    base.SOURCE=source
    cell=64*density
    atlas=Image.new('RGBA',(12*cell,4*cell))
    for group,name in enumerate(('combat','walk','skills')):
        _,frames=base.load(name)
        scale=(cell*51/64)/median(f.height for i,(f,_) in enumerate(frames) if i//4!=2)
        left_walk=source/'walk-left.png'
        registered_scale=None
        if name=='walk' and left_walk.exists():
            replacement=load_left_walk(base,left_walk)
            registered_scale=scale*median(f.height for f,_ in frames[12:])/median(f.height for f in replacement)
            frames[12:]=[(f,None) for f in replacement]
        for i,(frame,_) in enumerate(frames):
            row,col=divmod(i,4)
            row_scale=registered_scale if row==3 and registered_scale is not None else scale
            fit=frame.resize((round(frame.width*row_scale),round(frame.height*row_scale)),Image.Resampling.LANCZOS)
            x=round(cell/2-body_center(frame)*row_scale)
            y=round(cell*.921875)-fit.height
            if not(0<=x<=cell-fit.width and 0<=y<=cell-fit.height):
                raise ValueError(f'Lux {name}/{row}/{col} clipped at {x},{y},{fit.size}')
            atlas.alpha_composite(fit,((group*4+col)*cell+x,row*cell+y))
    return atlas
