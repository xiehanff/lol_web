"""Validate the actual exported Janna V2 atlases, both render densities."""
from pathlib import Path
from PIL import Image
import unittest

ROOT=Path(__file__).resolve().parents[2]
OUT=ROOT/'client/public/art/janna-v2'

class JannaAtlas(unittest.TestCase):
    def test_complete_four_direction_pose_cells(self):
        for file,density in [('atlas.png',2),('detail.webp',4)]:
            size=64*density
            with Image.open(OUT/file) as im:
                self.assertEqual(im.size,(12*size,4*size))
                for row in range(4):
                    frames=[im.crop((col*size,row*size,(col+1)*size,(row+1)*size)).convert('RGBA') for col in range(12)]
                    for frame in frames:
                        lo,hi=frame.getchannel('A').getextrema()
                        self.assertEqual(lo,0)
                        self.assertGreaterEqual(hi,240)
                        box=frame.getchannel('A').point(lambda a:255 if a>=128 else 0).getbbox()
                        self.assertIsNotNone(box)
                        self.assertGreater(box[2]-box[0],size*.30)
                        self.assertGreater(box[3]-box[1],size*.50)
                    self.assertEqual(len({f.tobytes() for f in frames[4:8]}),4)
                    self.assertEqual(len({f.tobytes() for f in frames[8:12]}),4)
