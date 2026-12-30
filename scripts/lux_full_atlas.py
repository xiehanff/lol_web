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

def build(base,source,density):
    base.SOURCE=source
    cell=64*density
    atlas=Image.new('RGBA',(12*cell,4*cell))
    for group,name in enumerate(('combat','walk','skills')):
        _,frames=base.load(name)
        scale=(cell*51/64)/median(f.height for i,(f,_) in enumerate(frames) if i//4!=2)
        for i,(frame,_) in enumerate(frames):
            row,col=divmod(i,4)
            fit=frame.resize((round(frame.width*scale),round(frame.height*scale)),Image.Resampling.LANCZOS)
            x=round(cell/2-body_center(frame)*scale)
            y=round(cell*.921875)-fit.height
            if not(0<=x<=cell-fit.width and 0<=y<=cell-fit.height):
                raise ValueError(f'Lux {name}/{row}/{col} clipped at {x},{y},{fit.size}')
            atlas.alpha_composite(fit,((group*4+col)*cell+x,row*cell+y))
    return atlas
