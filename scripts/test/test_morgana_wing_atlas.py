from pathlib import Path
from PIL import Image
import unittest,json
ROOT=Path(__file__).resolve().parents[2]
ART=ROOT/'client/public/art/morgana-v2'
class MorganaWingAtlasTest(unittest.TestCase):
    def test_complete_winged_atlas(self):
        manifest=json.loads((ROOT/'client/src/heroV2Manifests/morgana.json').read_text())
        self.assertEqual(manifest['columns'],24)
        self.assertEqual(set(manifest['empoweredPoses'].values()),set(range(12,24)))
        for name in ('atlas.png','detail.webp'):
            im=Image.open(ART/name).convert('RGBA');c=im.height//4;self.assertEqual(im.width,c*24)
            for row in range(4):
                for cols in (range(4,8),range(20,24)):
                    frames=[im.crop((i*c,row*c,(i+1)*c,(row+1)*c)).tobytes() for i in cols]
                    self.assertEqual(len(set(frames)),4)
                # R pose is larger in width than the same normal idle, proving
                # it contains the wing sculpture rather than a copied base frame.
                for col in range(12,24):
                    active=im.crop((col*c,row*c,(col+1)*c,(row+1)*c)).getchannel('A').point(lambda a:255 if a>=128 else 0).getbbox()
                    normal=im.crop((0,row*c,c,(row+1)*c)).getchannel('A').point(lambda a:255 if a>=128 else 0).getbbox()
                    self.assertGreater(active[2]-active[0],normal[2]-normal[0])
