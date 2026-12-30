"""Pixel-based guard for the actual exported normal and HD walk atlases."""
from pathlib import Path
import unittest
from PIL import Image

ART = Path(__file__).resolve().parents[2] / "client/public/art/tryndamere-v2"

class TryndamereWalkTest(unittest.TestCase):
    def test_blade_stays_on_authored_side_in_every_walk_frame(self):
        for name in ("atlas.png", "detail.webp"):
            atlas = Image.open(ART / name).convert("RGBA")
            cell = atlas.height // 4
            scale = cell / 384
            self.assertEqual(atlas.width, 12 * cell)

            def crop(frame, rect):
                return frame.crop(tuple(round(n * scale) for n in rect))

            def steel(frame, rect):
                # Bright low-chroma steel in the outer region; excludes skin,
                # leather, fur, face/helmet and the bronze crossguard.
                rgba = crop(frame, rect).tobytes()
                return sum(a > 200 and min(r,g,b) > 130 and max(r,g,b)-min(r,g,b) < 50
                           for r,g,b,a in zip(rgba[0::4],rgba[1::4],rgba[2::4],rgba[3::4]))

            for row in range(4):
                feet = []
                for col in range(4, 8):
                    with self.subTest(atlas=name,row=row,column=col):
                        frame = atlas.crop((col*cell,row*cell,(col+1)*cell,(row+1)*cell))
                        sides = [steel(frame,(65,275,150,345)), steel(frame,(275,275,350,345))]
                        expected = 1 if row == 2 else 0
                        self.assertGreater(sides[expected], 220*scale*scale, "missing blade on holding side")
                        self.assertLess(sides[1-expected], 10*scale*scale, "blade flipped to opposite side")
                        feet.append(crop(frame,(155,300,270,353)).tobytes())
                self.assertEqual(len(set(feet)), 4, "four independently authored foot poses retained")

if __name__ == "__main__":
    unittest.main()
