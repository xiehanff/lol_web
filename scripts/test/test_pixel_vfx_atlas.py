"""Validate shipped pixel atlas, provenance and frame registration geometry."""
import hashlib
import json
import unittest
from pathlib import Path
from PIL import Image

ROOT=Path(__file__).resolve().parents[2]
ART=ROOT/"client/public/art/pixel-vfx"

class PixelVfxAtlasTest(unittest.TestCase):
    def test_atlas_digest_and_transparent_gutters(self):
        sources=json.loads((ART/"sources.json").read_text())
        meta=json.loads((ROOT/"client/src/fx/pixelEffectAtlas.json").read_text())
        raw=(ART/"atlas.png").read_bytes()
        digest=hashlib.sha256(raw).hexdigest()
        self.assertEqual(sources["atlasSha256"],digest)
        self.assertEqual(meta["revision"],digest[:12])
        self.assertEqual(sources["license"],"CC0-1.0")
        self.assertEqual(set(sources["sheets"]),set(meta["effects"]))
        im=Image.open(ART/"atlas.png").convert("RGBA")
        self.assertEqual(im.size,(meta["width"],meta["height"]))
        self.assertLessEqual(im.width*im.height*4,16*1024*1024)
        alpha=im.getchannel("A")
        for name, info in meta["atlas"]["frames"].items():
            r=info["frame"];x,y,w,h=(r[k] for k in ("x","y","w","h"))
            with self.subTest(frame=name):
                self.assertEqual(alpha.crop((x,y,x+w,y+h)).getbbox(),(0,0,w,h))
                self.assertIsNone(alpha.crop((x-1,y-1,x+w+1,y)).getbbox())
                self.assertIsNone(alpha.crop((x-1,y+h,x+w+1,y+h+1)).getbbox())
                self.assertIsNone(alpha.crop((x-1,y,x,y+h)).getbbox())
                self.assertIsNone(alpha.crop((x+w,y,x+w+1,y+h)).getbbox())
