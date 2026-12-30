"""Pixel-level regression on the shipped normal and ultimate Vayne art."""
from pathlib import Path
from statistics import median
import unittest
from PIL import Image

ART=Path(__file__).resolve().parents[2]/'client/public/art/vayne-v2'


def _rgba(frame):
    return frame.get_flattened_data()


def _cloth(frame):
    pixels=[.2126*r+.7152*g+.0722*b for r,g,b,a in _rgba(frame)
            if a>=200 and 1.3*g<r and r>1.2*b and r<125]
    return median(pixels)


def _box(frame):
    return frame.getchannel('A').point(lambda a:255 if a>=128 else 0).getbbox()


class VayneLockedModelTest(unittest.TestCase):
    def test_all_128_frames_palette_gait_and_crouch(self):
        for name in ('atlas.png','detail.webp'):
            atlas=Image.open(ART/name).convert('RGBA');cell=atlas.height//4
            self.assertEqual(atlas.width,32*cell)
            def frame(row,col):
                return atlas.crop((col*cell,row*cell,(col+1)*cell,(row+1)*cell))
            for row in range(4):
                for col in range(32):
                    self.assertIsNotNone(_box(frame(row,col)),f'empty {name} {row}/{col}')
                self.assertGreater(_box(frame(row,0))[3]-_box(frame(row,0))[1],
                                   _box(frame(row,16))[3]-_box(frame(row,16))[1]+cell*.04,
                                   'ultimate must remain lower crouch')
                idle=_cloth(frame(row,0))
                for offset in (0,16):
                    for col in (0,1,2,3,4,5,6,7,10,15):
                        with self.subTest(asset=name,row=row,col=offset+col):
                            self.assertLess(abs(_cloth(frame(row,offset+col))-idle),8)
                    walk=[frame(row,offset+c) for c in (4,5,6,7)]
                    legs=[f.crop((round(cell*.15),round(cell*.62),round(cell*.85),round(cell*.94))).tobytes() for f in walk]
                    self.assertEqual(len(set(legs)),4,'distinct foot phases required')
                    bottoms=[_box(f)[3] for f in walk]
                    self.assertLessEqual(max(bottoms)-min(bottoms),2,'ground plane jumps')
                    tops=[_box(f)[1] for f in walk]
                    self.assertLess(max(tops)-min(tops),cell*.06,'head bobs excessively')

    def test_vertical_firing_really_has_center_weapon(self):
        for name in ('atlas.png','detail.webp'):
            atlas=Image.open(ART/name).convert('RGBA');cell=atlas.height//4;scale=cell/320
            for row in (0,2):
                for col in (2,3,10,15,18,19,26,31):
                    frame=atlas.crop((col*cell,row*cell,(col+1)*cell,(row+1)*cell))
                    top,bottom=(140,245) if row==0 else (30,100)
                    def steel(x0,x1):
                        rect=(round(x0*scale),round(top*scale),round(x1*scale),round(bottom*scale))
                        return sum(a>=200 and min(r,g,b)>130 and max(r,g,b)-min(r,g,b)<65
                                   for r,g,b,a in _rgba(frame.crop(rect)))/scale**2
                    with self.subTest(asset=name,row=row,col=col):
                        self.assertGreater(steel(115,205),70 if row==2 else 90,'center silver weapon missing')
                        self.assertLess(steel(10,80),30,'side weapon in vertical pose')
                        self.assertLess(steel(240,310),30,'side weapon in vertical pose')

if __name__=='__main__':unittest.main()
