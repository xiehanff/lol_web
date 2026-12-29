"""Correct the separately painted symmetric front/back robot gait's limb order."""
from pathlib import Path
from PIL import Image, ImageOps
p=Path(__file__).resolve().parents[1]/"client/public/art/blitzcrank-v2/atlas.png"
im=Image.open(p).convert("RGBA")
for row,col in [(0,4),(0,7),(2,7)]:
    box=(col*64,row*64,(col+1)*64,(row+1)*64)
    im.paste(ImageOps.mirror(im.crop(box)),box)
im.save(p,optimize=True)
