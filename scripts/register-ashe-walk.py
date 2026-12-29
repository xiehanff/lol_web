"""Apply a lower-body symmetry correction to the independently painted walk cells.
Ashe's waist and leg armour is bilaterally symmetric. The source model used the
same lead leg in both contact poses. Keep shoulders/bow untouched and reflect
only the gait's lower-body region for the second half-cycle in front/back.
"""
from pathlib import Path
from PIL import Image, ImageOps
ROOT=Path(__file__).resolve().parents[1]
dst=ROOT/"client/public/art/ashe-v2/atlas.png"
atlas=Image.open(dst).convert("RGBA")
for row in (0,2):
    for col in (6,7):
        # Reflect around fixed actor anchor x=32, leg y=43.
        box=(col*64,row*64+43,(col+1)*64,(row+1)*64)
        atlas.paste(ImageOps.mirror(atlas.crop(box)),box[:2])
atlas.save(dst,optimize=True)
