"""Compose three master-derived alpha sheets into a stable 12x4 atlas."""
from statistics import median
from PIL import Image

def load_sheet(path,rows=4):
    im=Image.open(path).convert('RGBA')
    assert im.getchannel('A').getextrema()[0]==0,'missing transparent backdrop'
    frames=[]
    for row in range(rows):
        line=[]
        for col in range(4):
            bounds=(round(col*im.width/4),round(row*im.height/rows),
                    round((col+1)*im.width/4),round((row+1)*im.height/rows))
            f=im.crop(bounds)
            alpha=f.getchannel('A')
            # Remove only extremely faint generation noise, never crop a visible part.
            f.putalpha(alpha.point(lambda a:0 if a<12 else a))
            box=f.getchannel('A').getbbox()
            if not box or not (box[0]>0 and box[1]>0 and box[2]<f.width and box[3]<f.height):
                raise ValueError(f'{path.name}: cell {row}/{col} must be fully contained')
            line.append((f,box))
        frames.append(line)
    return frames

def build_ezreal_atlas(src,density):
    sheets=[load_sheet(src/name) for name in ('combat.png','walk.png','skills.png')]
    correction=load_sheet(src/"up-correction.png",2)
    cell=64*density
    atlas=Image.new('RGBA',(12*cell,4*cell))
    # Use the same idle-referenced scale for every action in each direction;
    # use sheet median height only to reconcile the separate image sizes.
    idle=[box[3]-box[1] for row in sheets[0] for _,box in row[:1]]
    for group,rows in enumerate(sheets):
        heights=[b[3]-b[1] for series in rows for _,b in (series[:1] if group==0 else series)]
        ref=median(idle) if group==0 else median(heights)
        scale=cell*.80/ref
        max_width=max(b[2]-b[0] for series in rows for _,b in series)
        scale=min(scale,cell*.91/max_width)
        for row,series in enumerate(rows):
            row_scale=scale
            if row==2 and group in (0,2):
                series=correction[0 if group==0 else 1]
                ref2=(series[0][1][3]-series[0][1][1]) if group==0 else median(b[3]-b[1] for _,b in series)
                row_scale=min(cell*.80/ref2,cell*.91/max(b[2]-b[0] for _,b in series))
            for col,(f,b) in enumerate(series):
                frame=f.crop(b)
                frame=frame.resize((round(frame.width*row_scale),round(frame.height*row_scale)),Image.Resampling.LANCZOS)
                # Align feet; center by art's cell axis rather than by long gauntlet.
                x=round(cell/2+(b[0]-f.width/2)*row_scale)
                x=max(2,min(x,cell-frame.width-2))
                y=round(cell*.91-frame.height)
                if y<1:raise ValueError(f'oversized frame {group}/{row}/{col}')
                atlas.alpha_composite(frame,(cell*(group*4+col)+x,cell*row+y))
    return atlas
