"""Register the authored 2x2 meditating Master Yi source onto castW only."""
from statistics import median
from PIL import Image

def meditation_cells(source):
    image=Image.open(source).convert("RGBA")
    w,h=image.size
    alpha=image.getchannel("A").point(lambda a:255 if a>=128 else 0)
    # Real transparent gutters need not land on the exact midpoint; preserve
    # the down- and up-facing sword tips which sit near that divider.
    blank_x=[x for x in range(round(w*.4),round(w*.6)) if alpha.crop((x,0,x+1,h)).getbbox() is None]
    blank_y=[y for y in range(round(h*.4),round(h*.6)) if alpha.crop((0,y,w,y+1)).getbbox() is None]
    if not blank_x or not blank_y:raise ValueError("Missing transparent grid gutter")
    x_split,y_split=round(median(blank_x)),round(median(blank_y))
    xs,ys=(0,x_split,w),(0,y_split,h)
    for row in range(4):
        r,c=divmod(row,2)
        cell=image.crop((xs[c],ys[r],xs[c+1],ys[r+1]))
        # Match the project's original opaque-component cleanup, not RGB
        # keying: preserve green/silver sword colors and remove alpha fringe.
        alpha=cell.getchannel("A").point(lambda a:255 if a>=128 else 0)
        cell.putalpha(alpha)
        bounds=alpha.getbbox()
        if not bounds or bounds[0]<=2 or bounds[1]<=2 or bounds[2]>=cell.width-2 or bounds[3]>=cell.height-2:
            raise ValueError(f"Unpadded meditation frame {row}: {bounds}")
        yield cell.crop(bounds)

def register_meditation(atlas,source,density,cell=64):
    frames=list(meditation_cells(source))
    # Total height includes the complete vertical blade; same scale for all
    # directions. The lower silhouette is the body anchor (not the sword).
    scale=min(55/max(f.height for f in frames),60/max(f.width for f in frames))
    for row,frame in enumerate(frames):
        a=frame.getchannel("A"); xs=[]
        for y in range(round(frame.height*.68),frame.height):
            xs.extend(x for x in range(frame.width) if a.getpixel((x,y))>=128)
        if not xs:raise ValueError("No meditation body anchor")
        root=median(xs)
        width,height=round(frame.width*scale*density),round(frame.height*scale*density)
        x=round((cell/2-root*scale)*density)
        y=round(cell*.921875*density)-height
        if min(x,y)<0 or x+width>cell*density or y+height>cell*density:
            raise ValueError("Meditation silhouette clipped")
        resized=frame.resize((width,height),Image.Resampling.LANCZOS)
        origin=(9*cell*density,row*cell*density)
        atlas.paste((0,0,0,0),(*origin,origin[0]+cell*density,origin[1]+cell*density))
        atlas.alpha_composite(resized,(origin[0]+x,origin[1]+y))
