"""The authored Ezreal sheets must reproduce both shipping densities."""
from pathlib import Path
from PIL import Image
import sys
import unittest

ROOT=Path(__file__).resolve().parents[2]
sys.path.insert(0,str(ROOT/'scripts'))
from ezreal_full_atlas import build_ezreal_atlas

class EzrealAtlasTest(unittest.TestCase):
    def test_rebuild_matches_actual_atlases(self):
        source=ROOT/'art-source/ezreal-v2'
        assets=ROOT/'client/public/art/ezreal-v2'
        for density,name in [(2,'atlas.png'),(4,'detail.webp')]:
            with self.subTest(density=density):
                expected=build_ezreal_atlas(source,density)
                with Image.open(assets/name) as actual:
                    actual=actual.convert('RGBA')
                    self.assertEqual(actual.size,expected.size)
                    # Some lossless encoders normalize RGB below alpha zero.
                    self.assertEqual(actual.getchannel('A').tobytes(),expected.getchannel('A').tobytes())
                    for color in ['#172636','#c6c6c6']:
                        a=Image.new('RGBA',actual.size,color);a.alpha_composite(actual)
                        b=Image.new('RGBA',expected.size,color);b.alpha_composite(expected)
                        self.assertEqual(a.tobytes(),b.tobytes())
