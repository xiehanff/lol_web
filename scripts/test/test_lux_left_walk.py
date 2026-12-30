"""Regression for the authored four-phase left walk, not merely distinct bytes."""
from pathlib import Path
from statistics import median
from PIL import Image
import unittest

ROOT=Path(__file__).resolve().parents[2]
SOURCE=ROOT/'art-source/lux-v2'
OUT=ROOT/'client/public/art/lux-v2'

class LuxLeftWalkTest(unittest.TestCase):
    def test_near_side_blue_knee_alternates_contact_and_passing_poses(self):
        atlas=Image.open(OUT/'detail.webp').convert('RGBA')
        self.assertEqual(atlas.size,(3072,1024))
        knees=[]
        for col in range(4,8):
            sprite=atlas.crop((col*256,768,(col+1)*256,1024))
            knee=[]
            for y in range(180,216):
                for x in range(55,210):
                    r,g,b,a=sprite.getpixel((x,y))
                    if a>=200 and b>r+25 and b>g+5 and b>=145:knee.append((x,y))
            self.assertGreater(len(knee),40)
            knees.append((median(x for x,y in knee),median(y for x,y in knee)))
        self.assertLess(knees[0][0],knees[2][0]-30)
        self.assertGreater(knees[1][0],knees[3][0]+15)
        self.assertGreater(knees[1][1],knees[3][1]+5)

    def test_source_is_transparent_and_distinct(self):
        source=Image.open(SOURCE/'walk-left.png').convert('RGBA')
        self.assertEqual(source.getchannel('A').getextrema()[0],0)
        w,h=source.size
        cells=[source.crop((round(w*i/4),0,round(w*(i+1)/4),h)) for i in range(4)]
        self.assertEqual(len(set(c.tobytes() for c in cells)),4)

if __name__=='__main__':unittest.main()
