"""Create actual exported atlas contact sheets for style/locomotion review.
This does not modify hero art, nor decide whether art is aesthetically accepted.
Usage: python scripts/qa/hero-style-contact.py [hero IDs...]
"""
from pathlib import Path
import json
import sys
from PIL import Image, ImageDraw

ROOT=Path(__file__).resolve().parents[2]
OUT=ROOT/"logs/hero-acceptance/style-contact"
ART=ROOT/"client/public/art"
MANIFESTS=ROOT/"client/src/heroV2Manifests"
FRAMES=("idle","windup","attack","recover","walk1","walk2","walk3","walk4","castQ","castW","castE","castR")
DIRECTIONS=("down","right","up","left")
TILE=180

def draw_frame(canvas,draw,atlas,cell,row,col,x,y,label):
    frame=atlas.crop((col*cell,row*cell,(col+1)*cell,(row+1)*cell))
    frame=frame.resize((TILE,TILE),Image.Resampling.LANCZOS)
    canvas.paste(frame,(x,y),frame)
    draw.text((x+4,y+TILE+2),label,fill="white")

def hero_sheet(hero,m):
    path=ART/(hero+"-v2")/"detail.webp"
    atlas=Image.open(path).convert("RGBA");cell=atlas.height//4
    assert atlas.width==m["columns"]*cell
    pose_keys=tuple(m["poses"])
    if hero=="vayne":
        normal=tuple(k for k in pose_keys if not k.startswith("vayneR"))
        if m.get("empoweredPoses",{}).get("attack") is not None:
            m["poses"]["attackEmpowered"]=m["empoweredPoses"]["attack"];normal+=("attackEmpowered",)
    elif hero=="swain":normal=tuple(k for k in pose_keys if not k.startswith("demon"))
    else:normal=pose_keys
    forms=[("normal",normal)]
    if hero=="vayne":
        forms.append(("R",tuple(k for k in pose_keys if k.startswith("vayneR"))))
    if hero=="swain":
        extra=tuple(k for k in m["poses"] if k.startswith("demon"))
        if extra: forms.append(("R",extra))
    for form,keys in forms:
        keys=[k for k in keys if k in m["poses"]]
        o=Image.new("RGB",(TILE*len(keys),(TILE+22)*4),"#293747");d=ImageDraw.Draw(o)
        for row,direction in enumerate(DIRECTIONS):
            for col,key in enumerate(keys):
                draw_frame(o,d,atlas,cell,row,m["poses"][key],col*TILE,row*(TILE+22),direction+" "+key)
        o.save(OUT/(hero+"-"+form+".png"))

def main():
    OUT.mkdir(parents=True,exist_ok=True)
    roster={p.stem:json.loads(p.read_text()) for p in MANIFESTS.glob("*.json")}
    # Vi is an independently registered 12-column atlas; these are the
    # same poses as client/src/heroArtFrames.ts::viFrameColumn.
    roster["vi"]={"columns":12,"poses":{"idle":0,"windup":4,"attack":3,"recover":0,
        "walk1":8,"walk2":9,"walk3":10,"walk4":11,"castQ":5,"castW":3,"castE":6,"castR":7}}
    ids=sys.argv[1:] or sorted(roster)
    side=Image.new("RGB",(5*TILE,len(ids)*(TILE+22)),"#293747");d=ImageDraw.Draw(side)
    for i,hero in enumerate(ids):
        m=roster[hero];hero_sheet(hero,m)
        a=Image.open(ART/(hero+"-v2")/"detail.webp").convert("RGBA");cell=a.height//4
        for j,key in enumerate(("idle","walk1","walk2","walk3","walk4")):
            draw_frame(side,d,a,cell,1,m["poses"][key],j*TILE,i*(TILE+22),hero+" "+key)
    side.save(OUT/"roster-side-walk.png")
    print(f"{len(ids)} heroes; visual review sheets in {OUT}")

if __name__=="__main__":main()
