"""Register the authored four-direction Swain demon sheets on a larger cell.

Ordinary cells are reconstructed with the original 64px pipeline and padded,
never enlarged. Each demon frame is registered to the boot root and one common
scale. The hover gap is baked into the atlas, not collision or movement.
"""
from statistics import median
from PIL import Image

CELL = 80
ORDINARY_CELL = 64
GROUPS = ("demon-v2-combat", "demon-v2-hover", "demon-v2-skills")

def boot_root(frame):
    alpha = frame.getchannel("A")
    bottom = min(14, frame.height)
    xs = [x for y in range(frame.height-bottom, frame.height)
          for x in range(frame.width) if alpha.getpixel((x,y)) >= 128]
    if not xs:
        raise ValueError("Missing demon boot anchor")
    return median(xs)

def build(base, density):
    atlas = Image.new("RGBA", (24*CELL*density, 4*CELL*density))
    for group,name in enumerate(("combat","walk","skills")):
        (w,_),frames = base.load(name)
        scale=min(51/median(f.height for f,_ in frames),59/max(f.width for f,_ in frames))
        feet=[median(frames[r*4+c][1][3] for c in range(4)) for r in range(4)]
        for i,(frame,(l,t,_,b)) in enumerate(frames):
            row,col=divmod(i,4)
            width,height=round(frame.width*scale),round(frame.height*scale)
            img=frame.resize((width*density,height*density),Image.Resampling.LANCZOS)
            x=round(32+(l-(col+.5)*w/4)*scale)
            y=round(59+(t-feet[row])*scale)
            x=max(0,min(64-width,x));y=max(0,min(64-height,y))
            atlas.alpha_composite(img,(((group*4+col)*CELL+x+8)*density,(row*CELL+y+15)*density))

    sheets=[base.load(name)[1] for name in GROUPS]
    roots=[[boot_root(frame) for frame,_ in frames] for frames in sheets]
    # Full wings with 3 logical pixels of breathing room at both edges.
    scale=min(37/max(max(root,frame.width-root)
                     for frames,row_roots in zip(sheets,roots) for (frame,_),root in zip(frames,row_roots)),
              60/max(frame.height for frames in sheets for frame,_ in frames))
    for group,(frames,row_roots) in enumerate(zip(sheets,roots)):
        feet=[median(frames[r*4+c][1][3] for c in range(4)) for r in range(4)]
        for i,((frame,(_,top,_,bottom)),root) in enumerate(zip(frames,row_roots)):
            row,col=divmod(i,4)
            width,height=round(frame.width*scale*density),round(frame.height*scale*density)
            image=frame.resize((width,height),Image.Resampling.LANCZOS)
            # Keep body root on the same centerline; the source's row-relative
            # boot height retains subtle vertical wing/hover animation.
            x=round((CELL/2-root*scale)*density)
            y=round((65.5+(top-feet[row])*scale)*density)
            if x<0 or y<0 or x+width>CELL*density or y+height>CELL*density:
                raise ValueError(f"{GROUPS[group]} {row}/{col}: clipped silhouette {(x,y,width,height)}")
            atlas.alpha_composite(image,(((12+group*4+col)*CELL)*density+x,row*CELL*density+y))
    return atlas
