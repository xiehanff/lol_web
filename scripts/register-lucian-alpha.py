"""Remove translucent image-generation background before atlas segmentation."""
from PIL import Image
from pathlib import Path
src=Path(__file__).resolve().parents[1]/"art-source/lucian-v2"
im=Image.open(src/"combat-original.png").convert("RGBA")
# Keep original source colors, discard low-alpha gray fog; actual pixels peak 252.
im.putalpha(im.getchannel("A").point(lambda a:255 if a>=218 else 0))
im.save(src/"combat.png")
