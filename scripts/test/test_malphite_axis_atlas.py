"""Keep Malphite's accepted design intact when registering revised axial poses."""
import importlib.util
import json
from pathlib import Path
import tempfile
import unittest
from PIL import Image

ROOT = Path(__file__).resolve().parents[2]
SOURCE = ROOT / "art-source/malphite-v2"
OUT = ROOT / "client/public/art/malphite-v2"
TARGETS = {(0, 8), (0, 9), *( (2, c) for c in range(4, 10) )}


def visible(im):
    return (im.getchannel("A").tobytes(),
            Image.alpha_composite(Image.new("RGBA", im.size, (44, 58, 71, 255)), im).tobytes())


class MalphiteAxisAtlasTest(unittest.TestCase):
    def test_same_master_unchanged_cells_and_registered_revisions(self):
        cfg = json.loads((SOURCE / "registration.json").read_text())
        keys = [(f["row"], f["column"]) for s in cfg["overrides"] for f in s["frames"]]
        self.assertEqual(set(keys), TARGETS)
        self.assertEqual(len(keys), len(TARGETS))
        spec = importlib.util.spec_from_file_location("registered_tank_atlas", ROOT / "scripts/registered_tank_atlas.py")
        builder = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(builder)
        with tempfile.TemporaryDirectory() as path:
            original = Path(path)
            without_overrides = dict(cfg)
            without_overrides.pop("overrides")
            (original / "registration.json").write_text(json.dumps(without_overrides))
            for sheet in cfg["sheets"]:
                name = sheet["name"] + ".png"
                (original / name).symlink_to(SOURCE / name)
            for density, filename in [(2, "atlas.png"), (4, "detail.webp")]:
                with self.subTest(density=density):
                    old = builder.build_tank(builder.load_base(), original, density)
                    new = Image.open(OUT / filename).convert("RGBA")
                    rebuild = builder.build_tank(builder.load_base(), SOURCE, density)
                    c = cfg["cellSize"] * density
                    self.assertEqual(new.size, (12*c, 4*c))
                    self.assertEqual(visible(rebuild), visible(new))
                    changed = set()
                    for r in range(4):
                        for col in range(12):
                            box = (col*c, r*c, (col+1)*c, (r+1)*c)
                            if visible(old.crop(box)) != visible(new.crop(box)):
                                changed.add((r, col))
                    self.assertEqual(changed, TARGETS)
                    # Back walk's planted foot alternates between sides, with small
                    # height change (rather than a high-knee leap). Threshold alpha
                    # to ignore LANCZOS edge ringing.
                    offsets = []
                    for col in range(4, 8):
                        frame = new.crop((col*c, 2*c, (col+1)*c, 3*c))
                        alpha = frame.getchannel("A").point(lambda a: 255 if a >= 128 else 0)
                        left = alpha.crop((0, 3*c//4, c//2, c)).getbbox()[3]
                        right = alpha.crop((c//2, 3*c//4, c, c)).getbbox()[3]
                        offsets.append(left-right)
                    self.assertLess(offsets[0], 0)
                    self.assertGreater(offsets[2], 0)
                    self.assertLess(max(abs(n) for n in offsets), c*.05)


if __name__ == "__main__":
    unittest.main()
