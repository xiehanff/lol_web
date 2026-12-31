"""Pack the shared authored Talon W/R circular blade lighting pair."""
import json
from pathlib import Path
from PIL import Image

ROOT=Path(__file__).resolve().parents[1]
SOURCE=ROOT/'art-source/talon-v2/blades-round.png'
OUTPUT=ROOT/'client/public/art/talon-blades/atlas.png'
META=ROOT/'art-source/talon-v2/blades-qa.json'
CELL=256

def build():
    with Image.open(SOURCE) as original:
        sheet=original.convert('RGBA')
    w,h=sheet.size
    if w%2:raise ValueError('blade source needs two equal horizontal cells')
    atlas=Image.new('RGBA',(CELL*2,CELL))
    frames=[]
    for i in range(2):
        crop=sheet.crop((i*w//2,0,(i+1)*w//2,h))
        # Strip nearly transparent RGB noise without erasing the metal edge.
        a=crop.getchannel('A').point(lambda v:0 if v<12 else v)
        crop.putalpha(a)
        bbox=a.getbbox()
        if not bbox or bbox[0]<=3 or bbox[1]<=3 or bbox[2]>=crop.width-3 or bbox[3]>=crop.height-3:
            raise ValueError(f'empty or clipped blade {i}')
        frames.append((crop.crop(bbox),bbox))
    scale=224/max(max(f.width,f.height) for f,_ in frames)
    entries=[]
    for i,(sprite,bbox) in enumerate(frames):
        fit=sprite.resize((round(sprite.width*scale),round(sprite.height*scale)),Image.Resampling.LANCZOS)
        x,y=round((CELL-fit.width)/2),round((CELL-fit.height)/2)
        atlas.alpha_composite(fit,(i*CELL+x,y))
        entries.append({'source':SOURCE.name,'sourceBounds':bbox,'frame':[i*CELL,0,CELL,CELL],
                        'anchor':[.5,.5],'opaqueBoundsInCell':[x,y,x+fit.width,y+fit.height]})
    # Four gameplay labels reference only two stored physical texture cells.
    aliases=[{'name':skill+'-'+phase,**entries[i]} for skill in ('w','r')
             for i,phase in enumerate(('out','return'))]
    OUTPUT.parent.mkdir(parents=True,exist_ok=True)
    atlas.save(OUTPUT,optimize=True)
    META.write_text(json.dumps({'source':SOURCE.name,'sourceType':'original imagegen RGBA',
                               'atlas':'atlas.png','cell':CELL,'dimensions':atlas.size,'physicalFrames':2,
                               'rotation':'W/R centered spin 2.5 turns/s',
                               'frames':aliases},indent=2)+'\n')
    print(f'{OUTPUT}: {atlas.size}; two physical cells, four gameplay aliases')

if __name__=='__main__':build()
