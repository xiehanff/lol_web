"""Correct alternate-limb ordering in the symmetrical rock giant's walk atlas."""
from pathlib import Path
from PIL import Image, ImageOps
p=Path(__file__).resolve().parents[1]/"client/public/art/malphite-v2/atlas.png"
im=Image.open(p).convert("RGBA")
def crop(row,col):return im.crop((col*64,row*64,(col+1)*64,(row+1)*64))
def put(row,col,frame):im.paste(frame,(col*64,row*64))
# AI's 3rd down frame repeated the 1st planted side; mirror the separately
# painted 3rd and 4th pose to correct anatomical ordering. Shape is symmetric.
for col in (6,7):put(0,col,ImageOps.mirror(crop(0,col)))
# Back-facing sheet repeated the trailing side, and stepped on wrong phase.
old2,old4=crop(2,5),crop(2,7)
put(2,5,old4);put(2,7,old2)
put(2,6,ImageOps.mirror(crop(2,6)))
im.save(p,optimize=True)
