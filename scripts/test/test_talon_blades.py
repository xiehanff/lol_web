"""The source and installed texture are authored transparent weapons, not lines."""
from pathlib import Path
from PIL import Image
import unittest
import json
import hashlib

ROOT=Path(__file__).resolve().parents[2]

class TalonBladeArtTest(unittest.TestCase):
    def test_two_shared_blade_cells_have_transparent_gutters_and_real_metal(self):
        atlas=Image.open(ROOT/'client/public/art/talon-blades/atlas.png').convert('RGBA')
        info=json.loads((ROOT/'art-source/talon-v2/blades-qa.json').read_text())
        self.assertEqual(atlas.size,(512,256))
        self.assertEqual(info['rotation'],'W/R centered spin 2.5 turns/s')
        self.assertEqual(info['physicalFrames'],2)
        self.assertEqual(len({tuple(f['frame']) for f in info['frames']}),2)
        cells=[]
        for f in info['frames']:
            x,y,w,h=f['frame'];im=atlas.crop((x,y,x+w,y+h));cells.append(im)
            self.assertEqual(f['anchor'],[.5,.5])
            bbox=im.getchannel('A').point(lambda a:255 if a>=32 else 0).getbbox()
            self.assertIsNotNone(bbox)
            self.assertTrue(bbox[0]>10 and bbox[1]>10 and bbox[2]<246 and bbox[3]<246)
            self.assertGreater(len(set(im.getdata())),500)
        # W is a centered round double crescent. Both phases must preserve
        # the same hub and almost the same solid silhouette, no elongated hilt.
        w=cells[0].getchannel('A').point(lambda a:255 if a>=32 else 0).getbbox()
        self.assertLess(abs((w[2]-w[0])-(w[3]-w[1])),12)
        self.assertTrue(cells[0].getpixel((128,128))[3]>200)
        self.assertTrue(cells[1].getpixel((128,128))[3]>200)
        masks=[set((x,y) for x in range(256) for y in range(256) if c.getpixel((x,y))[3]>=128) for c in cells[:2]]
        self.assertGreater(len(masks[0]&masks[1])/len(masks[0]|masks[1]),.95)
        # Approved W round blade pixels are reused exactly, not re-painted.
        self.assertEqual(hashlib.sha256(atlas.tobytes()).hexdigest(),'390a52a31116f3f517b11bf7f71e7e04b983c0e517b207ddb491f5f48a517633')
        self.assertNotEqual(cells[0].tobytes(),cells[1].tobytes())
        self.assertEqual(cells[0].tobytes(),cells[2].tobytes())
        self.assertEqual(cells[1].tobytes(),cells[3].tobytes())

if __name__=='__main__':unittest.main()
