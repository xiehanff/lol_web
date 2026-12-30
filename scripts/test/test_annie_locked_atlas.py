"""Inspect shipped ordinary Annie and Tibbers sprites, including real palms."""
from pathlib import Path
from statistics import median
import unittest
from PIL import Image
ART=Path(__file__).resolve().parents[2]/'client/public/art/annie-v2'
class AnnieLockedAtlasTest(unittest.TestCase):
 def test_cells_consistent_palette_and_real_walk_steps(self):
  for name in ('atlas.png','detail.webp'):
   atlas=Image.open(ART/name).convert('RGBA');cell=atlas.height//4;self.assertEqual(atlas.width,16*cell)
   for row in range(4):
    frames=[atlas.crop((c*cell,row*cell,(c+1)*cell,(row+1)*cell)) for c in range(16)]
    self.assertTrue(all(f.getchannel('A').getbbox() for f in frames))
    def cloak(f):
     return median(.2126*r+.7152*g+.0722*b for r,g,b,a in f.get_flattened_data() if a>=200 and r>g*1.05 and b>g*1.07 and b>=r*.52 and r<155)
    for col in range(1,12):
     self.assertLess(abs(cloak(frames[col])-cloak(frames[0])),10,(name,row,col))
    legs=[f.crop((round(cell*.17),round(cell*.70),round(cell*.83),round(cell*.94))).tobytes() for f in frames[4:8]]
    self.assertEqual(len(set(legs)),4)
    self.assertNotEqual(frames[13].tobytes(),frames[14].tobytes())
    self.assertNotEqual(frames[14].tobytes(),frames[15].tobytes())
 def test_vertical_launch_palms_at_center(self):
  for name in ('atlas.png','detail.webp'):
   a=Image.open(ART/name).convert('RGBA');cell=a.height//4;s=cell/320
   for row,rect in [(0,(120,130,180,177)),(2,(135,22,187,54))]:
    for col in (2,8,9):
     f=a.crop((col*cell,row*cell,(col+1)*cell,(row+1)*cell));box=tuple(round(n*s) for n in rect)
     skin=sum(alpha>=200 and r>165 and r>g+10 and g>b+5 and g>90 for r,g,b,alpha in f.crop(box).get_flattened_data())/s**2
     self.assertGreater(skin,90,(name,row,col,'center palm absent'))
if __name__=='__main__':unittest.main()
