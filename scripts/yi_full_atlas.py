"""Build the one locked model from six independently authored action sheets."""
from statistics import median
from PIL import Image, ImageFilter
from yi_meditation_atlas import register_meditation

GROUPS=("model-combat","model-walk","model-skills","model-r-combat","model-r-sprint","model-r-skills")
CELL=64

def left_gait(source):
    sheet=Image.open(source/"model-left-jog.png").convert("RGBA")
    w,h=sheet.size
    for i in range(4):
        cell=sheet.crop((i*w//4,0,(i+1)*w//4,h))
        alpha=cell.getchannel("A").point(lambda a:255 if a>=128 else 0)
        cell.putalpha(alpha);box=alpha.getbbox()
        if not box or box[0]<2 or box[2]>cell.width-2:raise ValueError(f"Left gait clipped {i}: {box}")
        yield cell.crop(box),box

def body_root(frame):
    # Thin sword edges are negligible in the lower-body alpha centroid.
    a=frame.getchannel("A"); xs=[]
    for y in range(round(frame.height*.56),round(frame.height*.90)):
        xs.extend(x for x in range(frame.width) if a.getpixel((x,y))>=128)
    if not xs:raise ValueError("Missing body anchor")
    return median(xs)

def build(base,source,density):
    sheets=[base.load(name)[1] for name in GROUPS]
    combat=sheets[0]
    natural_height=median(combat[row*4][0].height for row in range(4))
    scale=min(52/natural_height,60/max(f.width for frames in sheets for f,_ in frames))
    atlas=Image.new("RGBA",(24*CELL*density,4*CELL*density))
    for group,frames in enumerate(sheets):
        for row in range(4):
            row_frames=frames[row*4:(row+1)*4]
            row_scale=scale
            if group==1 and row==3:
                # These four corrected frames come from same locked design,
                # but the horizontal strip renders at larger native pixels.
                corrected=list(left_gait(source))
                row_scale*=median(f.height for f,_ in row_frames)/median(f.height for f,_ in corrected)
                row_frames=corrected
            baseline=median(b[3] for _,b in row_frames)
            for col,(frame,(_,top,_,_)) in enumerate(row_frames):
                w,h=round(frame.width*row_scale*density),round(frame.height*row_scale*density)
                x=round((CELL/2-body_root(frame)*row_scale)*density)
                y=round((59+(top-baseline)*row_scale)*density)
                # Reject clipped silhouettes, but permit whole-frame translation
                # into transparent padding without changing frame scale.
                if w>CELL*density-2 or h>CELL*density-2:raise ValueError(f"Oversize {group}/{row}/{col}")
                x=max(1,min(CELL*density-w-1,x));y=max(1,min(CELL*density-h-1,y))
                image=frame.resize((w,h),Image.Resampling.LANCZOS)
                atlas.alpha_composite(image,(((group*4+col)*CELL*density+x),row*CELL*density+y))
    register_meditation(atlas,source/"meditation.png",density,CELL)
    return atlas

def sword_glow(atlas):
    """Bake only the cool green/silver blade surface from the locked art.
    This low density overlay is a reusable texture, not another hero pose."""
    atlas=atlas.convert("RGBA");w,h=atlas.size
    mask=Image.new("L",atlas.size)
    mask.putdata([min(a,255) if a>90 and b>=48 and g>=92 and g-r>=9 and g-b>=6 and b>=r-7 else 0
                  for r,g,b,a in atlas.getdata()])
    # Do not blur across neighboring sprite cells. The source blade can
    # run near a gutter, so feather to zero at the outermost pixel.
    result=Image.new("RGBA",atlas.size)
    cell=2*CELL
    for y in range(0,h,cell):
        for x in range(0,w,cell):
            part=mask.crop((x,y,x+cell,y+cell))
            blur=part.filter(ImageFilter.MaxFilter(5)).filter(ImageFilter.GaussianBlur(2))
            layer=Image.new("RGBA",(cell,cell),(60,255,142,0))
            layer.putalpha(blur.point(lambda a:round(a*.62)))
            edge=Image.new("RGBA",(cell,cell),(168,255,189,0));edge.putalpha(part.point(lambda a:round(a*.72)))
            layer.alpha_composite(edge)
            alpha=layer.getchannel("A")
            for i in range(cell):
                for n in (0,cell-1):
                    alpha.putpixel((i,n),0);alpha.putpixel((n,i),0)
            layer.putalpha(alpha);result.paste(layer,(x,y))
    return result
