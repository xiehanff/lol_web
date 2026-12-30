"""Validate coherent registered tank atlases and both normal/guarded walk cycles."""
from pathlib import Path
import json
import unittest
from PIL import Image
ROOT=Path(__file__).resolve().parents[2]

class RegisteredTankAtlasTest(unittest.TestCase):
    def test_all_registered_tanks(self):
        for config in (ROOT/"art-source").glob("*-v2/registration.json"):
            hero=config.parent.name[:-3]
            cfg=json.loads(config.read_text())
            manifest=json.loads((ROOT/"client/src/heroV2Manifests"/(hero+".json")).read_text())
            self.assertEqual(manifest.get("cellSize",64),cfg["cellSize"])
            self.assertEqual(manifest["columns"],4*len(cfg["sheets"]))
            for file,density in (("atlas.png",2),("detail.webp",4)):
                with self.subTest(hero=hero,atlas=file):
                    a=Image.open(ROOT/"client/public/art"/(hero+"-v2")/file).convert("RGBA")
                    c=cfg["cellSize"]*density;n=manifest["columns"]
                    self.assertEqual(a.size,(n*c,4*c))
                    for row in range(4):
                        frames=[a.crop((x*c,row*c,(x+1)*c,(row+1)*c)) for x in range(n)]
                        boxes=[f.getchannel("A").point(lambda a:255 if a>=128 else 0).getbbox() for f in frames]
                        self.assertTrue(all(b and min(b[:2])>0 and max(b[2:])<c for b in boxes))
                        
                        # Some authored giant claws extend below the measured foot
                        # anchor; those explicit footY registrations keep feet
                        # planted without cropping the arm. All walk sprites
                        # still use the same fixed baseline.
                        self.assertTrue(all(abs(b[3]-c*.921875)<c*.05 for b in boxes))
                        for group,sheet in enumerate(cfg["sheets"]):
                            if sheet["name"] not in ("walk","extra-guard"):continue
                            walk=frames[4*group:4*group+4];bb=boxes[4*group:4*group+4]
                            self.assertEqual(len(set(f.tobytes() for f in walk)),4)
                            self.assertLess(max(b[1] for b in bb)-min(b[1] for b in bb),c*.07)
