"""Pack Janna's two matched generated sprite sheets, preserving four directions."""
from collections import deque
from PIL import Image

def clean_alpha(f):
    alpha=f.getchannel('A').point(lambda a:0 if a<32 else min(255,round((a-32)*255/223)))
    w,h=f.size
    pixels=bytearray(alpha.tobytes())
    visited=bytearray(w*h)
    largest=[]
    for p,a in enumerate(pixels):
        if not a or visited[p]:continue
        q=deque([p]);visited[p]=1;component=[]
        while q:
            i=q.popleft();component.append(i)
            x,y=i%w,i//w
            for n in (i-1 if x else -1,i+1 if x<w-1 else -1,i-w if y else -1,i+w if y<h-1 else -1):
                if n>=0 and pixels[n] and not visited[n]:
                    visited[n]=1;q.append(n)
        if len(component)>len(largest):largest=component
    out=bytearray(w*h)
    for i in largest:out[i]=pixels[i]
    f.putalpha(Image.frombytes('L',f.size,bytes(out)))
    return f

def cell(im,col,row,n):
    x1,x2=round(col*im.width/n),round((col+1)*im.width/n)
    y1,y2=round(row*im.height/4),round((row+1)*im.height/4)
    return clean_alpha(im.crop((x1,y1,x2,y2)))

def place(f,size):
    # Fixed grid axis/baseline avoids scaling by the moving weapon or cloth.
    scale=size*.91/max(f.width,f.height)
    f=f.resize((round(f.width*scale),round(f.height*scale)),Image.Resampling.LANCZOS)
    canvas=Image.new('RGBA',(size,size))
    canvas.alpha_composite(f,((size-f.width)//2,(size-f.height)//2))
    return canvas

def build_janna_atlas(src,density):
    movement=Image.open(src/'movement.png').convert('RGBA')
    spells=Image.open(src/'spells.png').convert('RGBA')
    size=64*density
    atlas=Image.new('RGBA',(12*size,4*size))
    for row in range(4):
        for col,key in enumerate([0,5,6,5,1,2,3,4]):
            atlas.alpha_composite(place(cell(movement,key,row,8),size),(col*size,row*size))
        for col in range(4):
            atlas.alpha_composite(place(cell(spells,col,row,4),size),((col+8)*size,row*size))
    return atlas
