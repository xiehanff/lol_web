"""Export the full Leona movement/combat/skill set with one authored body scale.
Usage: uv run --with pillow python scripts/leona_full_atlas.py
"""
from pathlib import Path
import importlib.util
from PIL import Image

ROOT=Path(__file__).resolve().parents[1]
# In the authored sheets these are the stance centers in source-pixel coordinates.
# Sword thrusts deliberately extend beyond the silhouette center; bbox centering
# would shift the whole body every time the sword changes position.
ROOT_X={
    "combat":(183,483,786,1100,177,470,754,1100,176,485,790,1099,168,480,811,1096),
    "walk":(177,477,786,1094,188,475,786,1095,169,473,775,1087,154,462,768,1081),
    "skills":(177,475,768,1099,175,476,741,1102,169,472,779,1097,179,483,810,1104),
}
CELL=96
SCALE=.20

def load_base():
    spec=importlib.util.spec_from_file_location("vi_builder",Path(__file__).with_name("build-vi-v2-sprites.py"))
    base=importlib.util.module_from_spec(spec);spec.loader.exec_module(base)
    return base

def build_leona(base,source,density):
    base.SOURCE=source
    atlas=Image.new("RGBA",(12*CELL*density,4*CELL*density))
    for group,(sheet,roots) in enumerate(ROOT_X.items()):
        _,frames=base.load(sheet)
        for i,(f,(l,t,r,b)) in enumerate(frames):
            row,col=divmod(i,4)
            size=(round(f.width*SCALE*density),round(f.height*SCALE*density))
            sprite=f.resize(size,Image.Resampling.LANCZOS)
            x=round((CELL/2+(l-roots[i])*SCALE)*density)
            y=round(CELL*.921875*density)-sprite.height
            if min(x,y)<1 or x+sprite.width>=CELL*density or y+sprite.height>=CELL*density:
                raise ValueError(f"Clipping {sheet}/{row}/{col}: {(x,y)}, {size}")
            atlas.alpha_composite(sprite,((group*4+col)*CELL*density+x,row*CELL*density+y))
    return atlas

if __name__=="__main__":
    import sys
    source=Path(sys.argv[1]) if len(sys.argv)>1 else ROOT/"art-source/leona-v2"
    out=Path(sys.argv[2]) if len(sys.argv)>2 else ROOT/"client/public/art/leona-v2"
    out.mkdir(parents=True,exist_ok=True);base=load_base()
    build_leona(base,source,2).save(out/"atlas.png",optimize=True)
    build_leona(base,source,4).save(out/"detail.webp",lossless=True,method=3)
