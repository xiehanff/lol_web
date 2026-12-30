"""Export coherent tank atlas using authored body centers and uniform scale.

The root is the center of the character stance, not the sprite bounding box:
a long fist/branch/shield must not shift the entire body during animation.
Each hero supplies registration.json beside its authored RGBA sheets.
"""
from pathlib import Path
import importlib.util
import json
from PIL import Image

ROOT=Path(__file__).resolve().parents[1]

def load_base():
    spec=importlib.util.spec_from_file_location("vi_builder",Path(__file__).with_name("build-vi-v2-sprites.py"))
    base=importlib.util.module_from_spec(spec)
    spec.loader.exec_module(base);return base

def build_tank(base,source,density):
    cfg=json.loads((source/"registration.json").read_text())
    cell=cfg["cellSize"];base_scale=cfg["sourceScale"]
    if cell not in (64,80,96):raise ValueError("Invalid logical cell")
    sheets=cfg["sheets"];base.SOURCE=source
    atlas=Image.new("RGBA",(4*len(sheets)*cell*density,4*cell*density))
    def registered(frame,box,root,foot,scale):
        l,t,r,b=box
        size=(round(frame.width*scale*density),round(frame.height*scale*density))
        sprite=frame.resize(size,Image.Resampling.LANCZOS)
        x=round((cell/2+(l-root)*scale)*density)
        y=round((cell*.921875+(t-foot)*scale)*density)
        if min(x,y)<1 or x+sprite.width>=cell*density or y+sprite.height>=cell*density:
            raise ValueError(f"Clipped registered pose: {(x,y)}, {size}")
        return sprite,x,y
    for group,sheet in enumerate(sheets):
        scale=sheet.get("sourceScale",base_scale)
        _,frames=base.load(sheet["name"]);roots=sheet["rootX"]
        if len(roots)!=16:raise ValueError("Missing root anchors")
        feet=sheet.get("footY",[box[3] for f,box in frames])
        if len(feet)!=16:raise ValueError("Missing foot anchors")
        for i,(f,(l,t,r,b)) in enumerate(frames):
            row,col=divmod(i,4)
            sprite,x,y=registered(f,(l,t,r,b),roots[i],feet[i],scale)
            atlas.alpha_composite(sprite,((group*4+col)*cell*density+x,row*cell*density+y))
    # An independently authored revision of individual frames can share the
    # same master design. Keep the source intact; register it onto explicit
    # cells instead of moving body geometry to fit a weapon tip.
    for sheet in cfg.get("overrides",[]):
        _,frames=base.load(sheet["name"],sheet["rows"],sheet["cols"])
        for item in sheet["frames"]:
            frame,box=frames[item["source"]]
            scale=item.get("sourceScale",sheet.get("sourceScale",base_scale))
            row,col=item["row"],item["column"]
            if not (0<=row<4 and 0<=col<4*len(sheets)):
                raise ValueError("Invalid override target")
            stride=cell*density
            sprite,x,y=registered(frame,box,item["rootX"],item.get("footY",box[3]),scale)
            atlas.paste((0,0,0,0),(col*stride,row*stride,(col+1)*stride,(row+1)*stride))
            atlas.alpha_composite(sprite,(col*stride+x,row*stride+y))
    return atlas

if __name__=="__main__":
    import sys
    if len(sys.argv)==2:
        source=ROOT/"art-source"/f"{sys.argv[1]}-v2";out=ROOT/"client/public/art"/f"{sys.argv[1]}-v2"
    elif len(sys.argv)==3:source=Path(sys.argv[1]);out=Path(sys.argv[2])
    else:raise SystemExit("Usage: registered_tank_atlas.py <hero-id> OR <source> <out>")
    out.mkdir(parents=True,exist_ok=True);base=load_base()
    build_tank(base,source,2).save(out/"atlas.png",optimize=True)
    build_tank(base,source,4).save(out/"detail.webp",lossless=True,method=3)
