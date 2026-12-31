"""Structural gate for one actual exported hero atlas, not aesthetic approval."""
import argparse
import hashlib
import json
from pathlib import Path
from PIL import Image

ROOT=Path(__file__).resolve().parents[2]
POSES=('idle','windup','attack','recover','walk1','walk2','walk3','walk4','castQ','castW','castE','castR')
DIRECTIONS=('down','right','up','left')
WALK=POSES[4:8]

def visible_digest(frame):
    # Normalize invisible RGB; identical visual frames may have different hidden colors.
    layer=Image.new('RGBA',frame.size)
    layer.alpha_composite(frame)
    return hashlib.sha256(layer.tobytes()).hexdigest()

def audit(root,hero):
    errors=[];warnings=[];reports=[]
    assets=root/'client/public/art'/f'{hero}-v2'
    if hero=='vi':
        m={'id':'vi','columns':12,'cellSize':64,'poses':dict(zip(POSES,(0,4,3,0,8,9,10,11,5,3,6,7)))}
    else:
        path=root/'client/src/heroV2Manifests'/f'{hero}.json'
        if not path.exists():return {'hero':hero,'pass':False,'errors':['missing manifest'],'manualReviewRequired':True}
        m=json.loads(path.read_text())
    poses=m.get('poses',{});columns=m.get('columns',0);base=m.get('cellSize',64)
    if m.get('id')!=hero or not 12<=columns<=40 or base not in (64,80,96):
        errors.append('manifest id, column count or logical cell invalid')
    for name in POSES:
        if not isinstance(poses.get(name),int) or not 0<=poses[name]<columns:
            errors.append(f'missing/invalid required pose {name}')
    for density,file in [(2,'atlas.png'),(4,'detail.webp')]:
        path=assets/file
        if not path.exists():
            errors.append(f'{file}: missing');continue
        cell=base*density
        with Image.open(path) as im:
            if im.size!=(columns*cell,4*cell):
                errors.append(f'{file}: size {im.size}, expected {(columns*cell,4*cell)}');continue
            if 'A' not in im.getbands():errors.append(f'{file}: missing alpha')
            im=im.convert('RGBA')
            frames=[]
            for row,dir in enumerate(DIRECTIONS):
                f=[]
                for col in range(columns):
                    tile=im.crop((col*cell,row*cell,(col+1)*cell,(row+1)*cell))
                    alpha=tile.getchannel('A');lo,hi=alpha.getextrema()
                    box=alpha.point(lambda a:255 if a>=128 else 0).getbbox()
                    label=f'{file}/{dir}/{col}'
                    if not box or hi<128:errors.append(f'{label}: empty or effectively invisible')
                    if lo>0:errors.append(f'{label}: no transparent pixels')
                    if box and (box[0]==0 or box[1]==0 or box[2]==cell or box[3]==cell):
                        warnings.append(f'{label}: opaque edge contact; inspect clipping before acceptance')
                    f.append({'col':col,'bbox':box,'digest':visible_digest(tile)})
                if all(isinstance(poses.get(k),int) and 0<=poses[k]<columns for k in WALK):
                    w=[f[poses[k]] for k in WALK]
                    if len({v['digest'] for v in w})!=4:errors.append(f'{file}/{dir}: duplicate walk frame')
                    if all(v['bbox'] for v in w):
                        bottoms=[v['bbox'][3] for v in w]
                        if max(bottoms)-min(bottoms)>cell*.10:
                            warnings.append(f'{file}/{dir}: walking bottom drift >10%; review root and intended hover')
                frames.append({'direction':dir,'frames':f})
            reports.append({'file':file,'density':density,'size':im.size,'directions':frames})
    roster_path=root/'client/src/lobbyRoster.json'
    if roster_path.exists() and (assets/'atlas.png').exists():
        roster=json.loads(roster_path.read_text())
        if roster.get('sourceHashes',{}).get(hero)!=hashlib.sha256((assets/'atlas.png').read_bytes()).hexdigest():
            errors.append('lobby preview stale or hero missing; rebuild lobby roster')
    return {'hero':hero,'pass':not errors,'errors':errors,'warnings':warnings,'manualReviewRequired':True,
            'poses':poses,'atlases':reports}

def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('hero')
    parser.add_argument('--root',type=Path,default=ROOT)
    parser.add_argument('--out',type=Path)
    a=parser.parse_args()
    report=audit(a.root.resolve(),a.hero)
    out=a.out or a.root/'logs/hero-acceptance/style-contact'/f'{a.hero}-gate.json'
    out.parent.mkdir(parents=True,exist_ok=True);out.write_text(json.dumps(report,indent=2)+'\n')
    print(f"{a.hero}: structural={'PASS' if report['pass'] else 'FAIL'}; {len(report.get('warnings',[]))} review warnings; manual visual/animation review required; {out}")
    for e in report['errors']:print('ERROR:',e)
    raise SystemExit(0 if report['pass'] else 1)

if __name__=='__main__':main()
