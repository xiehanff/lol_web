"""Verify Talon's original sources, native atlases and stable registration."""
from pathlib import Path
import importlib.util
import tempfile
import json
import unittest
from PIL import Image

ROOT = Path(__file__).resolve().parents[2]
SOURCE = ROOT / "art-source/talon-v2"
OUT = ROOT / "client/public/art/talon-v2"


class TalonAtlasTest(unittest.TestCase):
    def test_sources_and_manifest(self):
        reg = json.loads((SOURCE / "registration.json").read_text())
        manifest = json.loads((ROOT / "client/src/heroV2Manifests/talon.json").read_text())
        self.assertEqual(manifest["columns"], 12)
        self.assertEqual(reg["cellSize"], manifest.get("cellSize", 64))
        self.assertEqual(len(reg["sheets"]), 3)
        for sheet in reg["sheets"]:
            self.assertEqual(len(sheet["rootX"]), 16)
            source = Image.open(SOURCE / (sheet["name"] + ".png")).convert("RGBA")
            self.assertEqual(source.getchannel("A").getextrema(), (0, 255))
            self.assertGreater(source.getchannel("A").histogram()[0], source.width * source.height // 2)

    def test_raised_w_only_replaces_two_horizontal_cast_frames(self):
        cfg = json.loads((SOURCE / "registration.json").read_text())
        keys = [(f["row"], f["column"]) for s in cfg["overrides"] for f in s["frames"]]
        self.assertEqual(keys, [(1, 9), (3, 9)])
        spec = importlib.util.spec_from_file_location("registered_tank_atlas", ROOT / "scripts/registered_tank_atlas.py")
        builder = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(builder)
        original_cfg = dict(cfg)
        original_cfg.pop("overrides")
        def visible(im):
            return (im.getchannel("A").tobytes(),
                    Image.alpha_composite(Image.new("RGBA", im.size, (39,52,67,255)), im).tobytes())
        with tempfile.TemporaryDirectory() as tmp:
            original = Path(tmp)
            (original / "registration.json").write_text(json.dumps(original_cfg))
            for sheet in cfg["sheets"]:
                name = sheet["name"] + ".png"
                (original / name).symlink_to(SOURCE / name)
            for density, name in ((2, "atlas.png"), (4, "detail.webp")):
                with self.subTest(density=density):
                    before = builder.build_tank(builder.load_base(), original, density)
                    after = Image.open(OUT / name).convert("RGBA")
                    rebuilt = builder.build_tank(builder.load_base(), SOURCE, density)
                    self.assertEqual(visible(after), visible(rebuilt))
                    cell = 64 * density
                    changed = set()
                    for row in range(4):
                        for col in range(12):
                            box = (col*cell, row*cell, (col+1)*cell, (row+1)*cell)
                            if visible(before.crop(box)) != visible(after.crop(box)):
                                changed.add((row, col))
                    self.assertEqual(changed, set(keys))

    def test_frames_are_complete_clean_and_walk_is_stable(self):
        for name, density in (("atlas.png", 2), ("detail.webp", 4)):
            with self.subTest(atlas=name):
                image = Image.open(OUT / name).convert("RGBA")
                cell = 64 * density
                self.assertEqual(image.size, (12 * cell, 4 * cell))
                for row in range(4):
                    frames = [image.crop((col * cell, row * cell, (col + 1) * cell, (row + 1) * cell))
                              for col in range(12)]
                    boxes = []
                    for frame in frames:
                        alpha = frame.getchannel("A")
                        box = alpha.point(lambda a: 255 if a >= 128 else 0).getbbox()
                        self.assertIsNotNone(box)
                        self.assertGreater(min(box[0], box[1], cell-box[2], cell-box[3]), 0)
                        boxes.append(box)
                        pixels, ap = frame.load(), alpha.load()
                        # Check near-white opaque pixels adjacent to transparency.
                        # Interior silver armor highlights must not be rejected.
                        for y in range(box[1], box[3]):
                            for x in range(box[0], box[2]):
                                if ap[x, y] >= 128 and min(pixels[x, y][:3]) >= 225:
                                    self.assertFalse(any(ap[ix, iy] < 8 for ix, iy in
                                                         ((x-1,y), (x+1,y), (x,y-1), (x,y+1))))
                    walk = boxes[4:8]
                    self.assertEqual({b[3] for b in walk}, {59*density})
                    self.assertLessEqual(max(b[1] for b in walk)-min(b[1] for b in walk), 2*density)
                    self.assertEqual(len({f.tobytes() for f in frames[4:8]}), 4)


if __name__ == "__main__":
    unittest.main()
