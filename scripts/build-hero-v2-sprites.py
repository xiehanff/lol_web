"""Rebuild a V2 hero from its current authored source, never an old atlas.

Usage: uv run --with pillow python scripts/build-hero-v2-sprites.py <hero> [cell size] [target height] [--detail]
Default output is atlas.png (2x); --detail writes detail.webp (4x).
Existing manifests are the source of logical cell sizes and column counts.
"""
from pathlib import Path
from statistics import median
import argparse
import importlib.util
import json
from PIL import Image

ROOT=Path(__file__).resolve().parents[1]
SCRIPTS=ROOT/"scripts"

def import_script(name):
    spec=importlib.util.spec_from_file_location(name.replace("-","_"),SCRIPTS/(name+".py"))
    module=importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module

base=import_script("build-vi-v2-sprites")
DENSITY=base.DENSITY
HEIGHTS={"garen":62,"pantheon":57,"tryndamere":60}

def specialized(hero,src,density):
    """Dispatch before reading generic sheets; some forms intentionally have none."""
    if hero=="ezreal":
        from ezreal_full_atlas import build_ezreal_atlas
        return build_ezreal_atlas(src,density),3
    if hero=="janna":
        from janna_full_atlas import build_janna_atlas
        return build_janna_atlas(src,density),3
    if (src/"registration.json").exists():
        from registered_tank_atlas import build_tank
        return build_tank(base,src,density),3
    if hero=="masteryi" and (src/"model-r-sprint.png").exists():
        from yi_full_atlas import build
        return build(base,src,density),3
    if hero=="vayne":
        from vayne_full_atlas import build_vayne_atlas
        return build_vayne_atlas(density,source=src),3
    if hero=="annie":
        from annie_full_atlas import build_annie_atlas
        return build_annie_atlas(density,source=src),3
    if hero=="swain" and (src/"demon-v2-combat.png").exists():
        from swain_demon_atlas import build
        return build(base,density),3
    if hero=="lux":
        from lux_full_atlas import build
        return build(base,src,density),3
    if hero=="jinx":
        from jinx_full_atlas import build
        return build(base,src,density),3
    if hero=="leona":
        from leona_full_atlas import build_leona
        return build_leona(base,src,density),3
    # These recipes author high detail once and downsample exactly as their
    # standalone generators do; do not write the opposite density or QA data.
    if hero=="akali":
        full=import_script("build-akali-crouch-atlas").build(src,None);method=4
    elif hero=="missfortune":
        full=import_script("missfortune-redesign-atlas").build(src,None);method=3
    elif hero in ("pantheon","leesin"):
        full=import_script("build-pantheon-leesin-atlases").build(hero,src,None);method=4
    elif hero in ("ashe","lucian"):
        full=import_script("marksman-redraw-atlas").build(hero,src,None);method=3
    elif hero=="xinzhao":
        full=import_script("build-xinzhao-atlas").build(src,None);method=4
    else:
        return None
    if density==2:
        full=full.resize((full.width//2,full.height//2),Image.Resampling.LANCZOS)
    return full,method

def build_standard(hero,src,cell,height,density):
    names=["combat","walk","skills"]+[p.stem for p in sorted(src.glob("extra*.png"))]
    loaded=[base.load(n) for n in names]
    common_height=min(height,min((cell-5)*median(f.height for f,b in frames)/max(f.width for f,b in frames)
                                 for _,frames in loaded))
    atlas=Image.new("RGBA",(cell*density*4*len(names),cell*density*4))
    for group,((w,h),frames) in enumerate(loaded):
        scale=(height if cell==64 else common_height)/median(f.height for f,b in frames)
        scale=min(scale,(cell-5)/max(f.width for f,b in frames))
        feet=[median(frames[r*4+c][1][3] for c in range(4)) for r in range(4)]
        for i,(frame,(l,t,r,b)) in enumerate(frames):
            row,col=divmod(i,4)
            width,height_px=round(frame.width*scale),round(frame.height*scale)
            img=frame.resize((width*density,height_px*density),Image.Resampling.LANCZOS)
            x=round(cell/2+(l-(col+.5)*w/4)*scale)
            y=round(cell*.921875+(t-feet[row])*scale)
            xx=max(0,min(cell-width,x)); yy=max(0,min(cell-height_px,y))
            if x!=xx or y!=yy:print(f"QC root offset: {names[group]}/{row}/{col}: ({x},{y})->({xx},{yy})")
            if width>cell or height_px>cell:raise ValueError(f"oversize {names[group]}/{row}/{col}")
            atlas.alpha_composite(img,(((group*4+col)*cell+xx)*density,(row*cell+yy)*density))
    if hero=="tryndamere":
        from tryndamere_gait import correct_tryndamere_gait
        correct_tryndamere_gait(atlas)
    if hero=="malphite":
        # The still-current Malphite's authored legacy correction is required
        # in both densities. New registered heroes must never use it.
        from sprite_atlas_corrections import correct_gait
        correct_gait(hero,atlas)
    if hero=="morgana":
        from morgana_hand_registration import align_morgana_palms
        align_morgana_palms(atlas)
    if hero=="veigar":
        from veigar_gem_registration import align_veigar_gems
        align_veigar_gems(atlas)
    return atlas,3

def validate_atlas(hero,atlas,density,manifest):
    cell=manifest.get("cellSize",64)*density
    expected=(manifest["columns"]*cell,4*cell)
    if atlas.size!=expected:
        raise ValueError(f"{hero}: atlas dimensions {atlas.size} disagree with manifest {expected}")
    # Complete cell coverage; each actual authored walking pose is distinct.
    # Use alpha bounds, not RGB under fully transparent pixels.
    for row in range(4):
        frames=[atlas.crop((c*cell,row*cell,(c+1)*cell,(row+1)*cell))
                for c in range(manifest["columns"])]
        if any(not f.getchannel("A").getbbox() for f in frames):
            raise ValueError(f"{hero}: empty frame in row {row}")
        columns=[manifest["poses"]["walk"+str(i)] for i in range(1,5)]
        if len(set(frames[c].tobytes() for c in columns))!=4:
            raise ValueError(f"{hero}: duplicate walk frames in row {row}")

def build(hero,cell=None,height=None,density=DENSITY,detail=False):
    if density not in (2,4) or detail!=(density==4):
        raise ValueError("detail must be 4x density and fallback must be 2x")
    src=ROOT/"art-source"/f"{hero}-v2"
    out=ROOT/"client/public/art"/f"{hero}-v2"
    if hero=="vi":
        # Vi's independent pose mapping is intentionally not a manifest.
        base.SOURCE=src;base.OUT=out
        base.build(density=density,detail=detail)
        return
    path=ROOT/"client/src/heroV2Manifests"/f"{hero}.json"
    manifest=json.loads(path.read_text()) if path.exists() else None
    if manifest and cell is not None and cell!=manifest.get("cellSize",64):
        raise ValueError(f"{hero}: requested cell {cell} disagrees with current manifest")
    cell=cell or (manifest.get("cellSize",64) if manifest else 64)
    if cell not in (64,80,96):raise ValueError("cell must be 64, 80, or 96")
    height=height if height is not None else HEIGHTS.get(hero,51)
    base.SOURCE=src
    result=specialized(hero,src,density)
    if result is None:result=build_standard(hero,src,cell,height,density)
    atlas,method=result
    if manifest is None:
        manifest={"id":hero,"columns":atlas.width//(cell*density),"cellSize":cell,"revision":"1",
                  "poses":{"idle":0,"windup":1,"attack":2,"recover":3,"walk1":4,"walk2":5,"walk3":6,
                           "walk4":7,"castQ":8,"castW":9,"castE":10,"castR":11}}
    validate_atlas(hero,atlas,density,manifest)
    out.mkdir(parents=True,exist_ok=True)
    if detail:
        # Locked-model recipes preserve authored RGB even beneath zero alpha.
        atlas.save(out/"detail.webp",lossless=True,method=method,exact=hero in ("vayne","annie"))
    else:
        atlas.save(out/"atlas.png",optimize=True)
        if hero=="masteryi" and (src/"model-r-sprint.png").exists():
            from yi_full_atlas import sword_glow
            sword_glow(atlas).save(out/"blade-glow.webp",lossless=True,method=3)
    if not path.exists():path.write_text(json.dumps(manifest,indent=2)+"\n")
    print(f"{hero}: {manifest['columns']*4} frames, {atlas.size}, {4 if detail else 2}x")

if __name__=="__main__":
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument("hero")
    parser.add_argument("cell",type=int,nargs="?")
    parser.add_argument("height",type=int,nargs="?")
    parser.add_argument("--detail",action="store_true")
    args=parser.parse_args()
    build(args.hero,args.cell,args.height,density=4 if args.detail else 2,detail=args.detail)
