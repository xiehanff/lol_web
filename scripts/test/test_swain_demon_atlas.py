import hashlib
import unittest
from pathlib import Path
from PIL import Image

ROOT=Path(__file__).resolve().parents[2]/"client/public/art/swain-v2"
class SwainDemonAtlasTest(unittest.TestCase):
    def test_normal_art_unchanged_and_demon_frames_distinct(self):
        fixtures=[
            ("atlas.png",2,"1f13075c718089d413b04f40bc168e7f98f76add353fe30931c1f36e6cafd514"),
            ("detail.webp",4,"723b6087ddc9dfa0bc535d5347847b89364e74bd04e82b63f25be47f6f029076"),
        ]
        for name,density,expected in fixtures:
            with self.subTest(name=name):
                image=Image.open(ROOT/name).convert("RGBA");c=80*density
                self.assertEqual(image.size,(24*c,4*c))
                sha=hashlib.sha256()
                for row in range(4):
                    for col in range(12):
                        x=col*c+8*density;y=row*c+15*density
                        frame=image.crop((x,y,x+64*density,y+64*density))
                        bg=Image.new("RGB",frame.size,"#56606d");bg.paste(frame,(0,0),frame)
                        sha.update(bg.tobytes());sha.update(frame.getchannel("A").tobytes())
                    cells=[]
                    for col in range(12,24):
                        f=image.crop((col*c,row*c,(col+1)*c,(row+1)*c))
                        b=f.getchannel("A").point(lambda a:255 if a>=24 else 0).getbbox()
                        self.assertIsNotNone(b)
                        self.assertGreater(b[0],0);self.assertLess(b[2],c)
                        self.assertGreater(b[1],0);self.assertLess(b[3],c)
                        cells.append(f.tobytes())
                    self.assertEqual(len(set(cells)),12)
                self.assertEqual(sha.hexdigest(),expected)
