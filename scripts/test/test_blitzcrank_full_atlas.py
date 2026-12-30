"""Ensure all 48 coherent Blitzcrank sprites stay grounded and directionally aligned."""
from pathlib import Path
import json
import unittest
from PIL import Image
ROOT=Path(__file__).resolve().parents[2]
ART=ROOT/"client/public/art/blitzcrank-v2"

class BlitzcrankFullAtlasTest(unittest.TestCase):
    def test_all_frames_and_centered_q(self):
        m=json.loads((ROOT/"client/src/heroV2Manifests/blitzcrank.json").read_text())
        self.assertEqual(m["cellSize"],80)
        self.assertEqual(m["columns"],12)
        for name,density in (("atlas.png",2),("detail.webp",4)):
            atlas=Image.open(ART/name).convert("RGBA");c=80*density
            self.assertEqual(atlas.size,(12*c,4*c))
            for row in range(4):
                frames=[atlas.crop((x*c,row*c,(x+1)*c,(row+1)*c)) for x in range(12)]
                bounds=[f.getchannel("A").point(lambda a:255 if a>=128 else 0).getbbox() for f in frames]
                self.assertTrue(all(b and min(b[:2])>0 and max(b[2:])<c for b in bounds))
                self.assertTrue(all(abs(b[3]-c*.921875)<2 for b in bounds))
                self.assertEqual(len(set(f.tobytes() for f in frames[4:8])),4)
                self.assertLess(max(b[1] for b in bounds[4:8])-min(b[1] for b in bounds[4:8]),c*.035)
                q=frames[8].resize((320,320),Image.Resampling.LANCZOS)
                # Check visible, central TOWARD-camera and away-camera fist
                # steel at the authored extreme. Side attacks must extend.
                region=((130,249,186,287),(252,205,270,242),(131,82,188,110),(48,205,67,244))[row]
                pts=[(x,y) for y in range(region[1],region[3]) for x in range(region[0],region[2])
                     if (lambda p:p[3]>=128 and p[0]>p[2]+35 and p[0]>p[1] and p[1]>60)(q.getpixel((x,y)))]
                self.assertGreater(len(pts),60,(name,row))
                if row in (0,2):self.assertLess(abs(sum(x for x,y in pts)/len(pts)-160),7)
