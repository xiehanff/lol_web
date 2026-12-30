"""Guard the complete same-design Leona redraw and measured E sword geometry."""
from pathlib import Path
import json
import unittest
from PIL import Image

ROOT=Path(__file__).resolve().parents[2]
ART=ROOT/"client/public/art/leona-v2"

class LeonaFullAtlasTest(unittest.TestCase):
    def test_pose_rows_and_centered_vertical_sword(self):
        m=json.loads((ROOT/"client/src/heroV2Manifests/leona.json").read_text())
        self.assertEqual(m["cellSize"],96)
        self.assertEqual(m["columns"],12)
        for name,density in (("atlas.png",2),("detail.webp",4)):
            with self.subTest(name=name):
                atlas=Image.open(ART/name).convert("RGBA");c=96*density
                self.assertEqual(atlas.size,(12*c,4*c))
                for row in range(4):
                    frames=[atlas.crop((x*c,row*c,(x+1)*c,(row+1)*c)) for x in range(12)]
                    bounds=[f.getchannel("A").point(lambda a:255 if a>=128 else 0).getbbox() for f in frames]
                    self.assertTrue(all(b and min(b[:2])>0 and max(b[2:])<c for b in bounds))
                    self.assertTrue(all(abs(b[3]-c*.921875)<2 for b in bounds))
                    self.assertEqual(len(set(f.tobytes() for f in frames[4:8])),4)
                    self.assertLess(max(b[1] for b in bounds[4:8])-min(b[1] for b in bounds[4:8]),c*.035)
                    for index in (2,10):
                        f=frames[index].resize((320,320),Image.Resampling.LANCZOS)
                        # White steel blade, not gold trim: find pale steel
                        # run in the tip corridor in the authored direction.
                        if row==0:
                            region=(148,235,173,275)
                        elif row==2:
                            region=(148,85,173,137)
                        elif row==1:
                            region=(240,191,305,220)
                        else:
                            region=(15,191,80,220)
                        pts=[(x,y) for y in range(region[1],region[3]) for x in range(region[0],region[2])
                            if (lambda p:p[3]>128 and p[0]>160 and p[1]>135 and p[2]>100 and p[0]-p[2]<100)(f.getpixel((x,y)))]
                        self.assertGreater(len(pts),10, (name,row,index))
                        if row in (0,2):
                            self.assertLess(abs(sum(x for x,y in pts)/len(pts)-160),7,(name,row,index))
