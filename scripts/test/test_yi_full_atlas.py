import importlib.util
import sys
import unittest
from pathlib import Path
from PIL import Image

ROOT=Path(__file__).resolve().parents[2]
sys.path.insert(0,str(ROOT/"scripts"))
from yi_full_atlas import build,sword_glow

class YiLockedAtlasTest(unittest.TestCase):
    def test_all_frames_and_reproducible_source_registration(self):
        spec=importlib.util.spec_from_file_location("base",ROOT/"scripts/build-vi-v2-sprites.py")
        base=importlib.util.module_from_spec(spec);spec.loader.exec_module(base)
        base.SOURCE=ROOT/"art-source/masteryi-v2"
        folder=ROOT/"client/public/art/masteryi-v2"
        expected=Image.open(folder/"atlas.png").convert("RGBA")
        generated=build(base,base.SOURCE,2)
        self.assertEqual(expected.tobytes(),generated.tobytes())
        detail=Image.open(folder/"detail.webp").convert("RGBA")
        for image,density in ((expected,2),(detail,4)):
            cell=64*density
            self.assertEqual(image.size,(24*cell,4*cell))
            for row in range(4):
                frames=[image.crop((col*cell,row*cell,(col+1)*cell,(row+1)*cell)) for col in range(24)]
                self.assertTrue(all(f.getchannel("A").getbbox() for f in frames))
                for cols in ((4,5,6,7),(16,17,18,19)):
                    self.assertEqual(len({frames[c].tobytes() for c in cols}),4)
                m=frames[9].getchannel("A").point(lambda a:255 if a>=128 else 0).getbbox()
                self.assertGreater(m[1],0);self.assertLess(m[3],cell)
                self.assertGreater(m[3]-m[1],cell*.8) # complete upright blade
        mask=Image.open(folder/"blade-glow.webp").convert("RGBA")
        self.assertEqual(mask.size,expected.size)
        baked=sword_glow(expected)
        self.assertEqual(mask.getchannel("A").tobytes(),baked.getchannel("A").tobytes())
        visible=lambda src:Image.alpha_composite(Image.new("RGBA",src.size,(0,0,0,255)),src).tobytes()
        self.assertEqual(visible(mask),visible(baked))
        for row in range(4):
            for col in range(24):
                bounds=mask.crop((128*col,128*row,128*(col+1),128*(row+1))).getchannel("A").getbbox()
                self.assertIsNotNone(bounds)
                self.assertGreater(bounds[0],0);self.assertGreater(bounds[1],0)
                self.assertLess(bounds[2],128);self.assertLess(bounds[3],128)
