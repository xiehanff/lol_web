from pathlib import Path
from PIL import Image
import unittest
ART=Path(__file__).resolve().parents[2]/'client/public/art/veigar-v2'
class VeigarRegistrationTest(unittest.TestCase):
    def test_unique_walk_and_centered_gems(self):
        for name in ('atlas.png','detail.webp'):
            im=Image.open(ART/name).convert('RGBA');c=im.height//4
            self.assertEqual(im.width,c*12)
            for row in range(4):
                frames=[im.crop((i*c,row*c,(i+1)*c,(row+1)*c)).tobytes() for i in range(4,8)]
                self.assertEqual(len(set(frames)),4)
            for row,col,y in ((0,2,209),(0,8,194),(0,11,194),(2,2,26),(2,8,23),(2,11,24)):
                frame=im.crop((col*c,row*c,(col+1)*c,(row+1)*c)).resize((320,320))
                px=frame.getpixel((160,y))
                self.assertGreater(px[3],180)
                self.assertGreater(px[2],px[1])
