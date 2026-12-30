"""Jinx's single-model sheets. Register on the body, not cell padding/weapon width."""
from statistics import median
from PIL import Image

def center_body(frame):
    w,h=frame.size
    # Lower body axis: use legs + belt, exclude the cyan braids.
    pixels=frame.load()
    xs=[]
    for y in range(round(h*.60),round(h*.92)):
        for x in range(w):
            r,g,b,a=pixels[x,y]
            if a>=128 and not (b>r*1.25 and g>r*1.25):
                xs.append(x)
    if not xs:raise ValueError("missing lower body anchor")
    # Median of silhouette center per row prevents a raised sole or shoulder
    # from translating the whole actor to the side.
    return median(xs)

def build(base, source, density):
    base.SOURCE=source
    cell=64*density
    atlas=Image.new("RGBA",(16*cell,4*cell))
    for group,name in enumerate(("combat","walk","skills","extra-rocket-walk")):
        _,frames=base.load(name)
        # North gun extends above the hair, so do NOT normalize its total
        # height to south/profile body height.
        ordinary=[f.height for i,(f,_) in enumerate(frames) if i//4!=2]
        scale=cell*(51/64)/median(ordinary)
        for i,(frame,_) in enumerate(frames):
            row,col=divmod(i,4)
            size=(round(frame.width*scale),round(frame.height*scale))
            fit=frame.resize(size,Image.Resampling.LANCZOS)
            x=round(cell/2-center_body(frame)*scale)
            y=round(cell*.921875)-fit.height
            if x<0 or x+fit.width>cell or y<0 or y+fit.height>cell:
                raise ValueError(f"{name}/{row}/{col}: anchor clipped {x},{y},{fit.size}")
            atlas.alpha_composite(fit,((group*4+col)*cell+x,row*cell+y))
    # Newly authored alternate steps, same master design. No mirrored
    # clothing or weapon; only these full source frames replace weak gait.
    for filename,cells in [
        ('north-right-step.png',[(2,7),(2,15)]),
        ('rocket-front-right-step.png',[(0,14),(0,15)]),
    ]:
        source_pair=Image.open(source/filename).convert('RGBA')
        for j,(row,col) in enumerate(cells):
            f=source_pair.crop((j*source_pair.width//2,0,(j+1)*source_pair.width//2,source_pair.height))
            mask=f.getchannel('A').point(lambda a:255 if a>=160 else 0)
            bbox=mask.getbbox()
            if bbox is None:raise ValueError(filename)
            f.putalpha(mask)
            f=f.crop(bbox)
            old=atlas.crop((col*cell,row*cell,(col+1)*cell,(row+1)*cell))
            old_height=old.getchannel('A').point(lambda a:255 if a>=128 else 0).getbbox()
            scale=(old_height[3]-old_height[1])/f.height
            fit=f.resize((round(f.width*scale),round(f.height*scale)),Image.Resampling.LANCZOS)
            x=round(cell/2-center_body(f)*scale)
            y=round(cell*.921875)-fit.height
            if not (0<=x<=cell-fit.width and 0<=y<=cell-fit.height):
                raise ValueError(f'{filename} clipped')
            target=Image.new('RGBA',(cell,cell));target.alpha_composite(fit,(x,y))
            atlas.paste(target,(col*cell,row*cell))
    return atlas
