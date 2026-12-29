"""Apply the registered ashe gait correction to the standard atlas."""
from pathlib import Path
from PIL import Image
from sprite_atlas_corrections import correct_gait
p=Path(__file__).resolve().parents[1]/"client/public/art/ashe-v2/atlas.png"
im=Image.open(p).convert("RGBA")
correct_gait("ashe",im)
im.save(p,optimize=True)
