"""Apply the registered malphite gait correction to the standard atlas."""
from pathlib import Path
from PIL import Image
from sprite_atlas_corrections import correct_gait
p=Path(__file__).resolve().parents[1]/"client/public/art/malphite-v2/atlas.png"
im=Image.open(p).convert("RGBA")
correct_gait("malphite",im)
im.save(p,optimize=True)
