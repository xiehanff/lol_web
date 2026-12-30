"""Protect dispatch ordering, manifest size and selected-density output."""
import importlib.util
import json
from pathlib import Path
import sys
from tempfile import TemporaryDirectory
from types import SimpleNamespace
import unittest
from unittest.mock import Mock,patch
from PIL import Image

SCRIPTS=Path(__file__).resolve().parents[1]
sys.path.insert(0,str(SCRIPTS))
spec=importlib.util.spec_from_file_location("hero_builder_test",SCRIPTS/"build-hero-v2-sprites.py")
builder=importlib.util.module_from_spec(spec);spec.loader.exec_module(builder)

def atlas_fixture(columns=12,density=2):
    cell=64*density;atlas=Image.new("RGBA",(columns*cell,4*cell))
    for row in range(4):
        for col in range(columns):
            sprite=Image.new("RGBA",(5+col,5),(80,90,100,255))
            atlas.paste(sprite,(col*cell+8,row*cell+8))
    return atlas

class HeroAtlasDispatchTest(unittest.TestCase):
    def test_current_locked_model_recipes_need_no_legacy_sheets(self):
        src=Path("/nonexistent/source")
        for hero,name,fn,columns in (("vayne","vayne_full_atlas","build_vayne_atlas",32),
                                     ("annie","annie_full_atlas","build_annie_atlas",16)):
            with self.subTest(hero=hero):
                generated=atlas_fixture(columns)
                build=Mock(return_value=generated)
                module=SimpleNamespace(**{fn:build})
                with patch.dict(sys.modules,{name:module}),patch.object(builder.base,"load",side_effect=AssertionError("old sheet read")):
                    actual,_=builder.specialized(hero,src,2)
                self.assertIs(actual,generated);build.assert_called_once_with(2,source=src)
        for hero,name,columns in (("akali","build-akali-crouch-atlas",16),
                                  ("missfortune","missfortune-redesign-atlas",12)):
            with self.subTest(hero=hero):
                generated=atlas_fixture(columns,4)
                build=Mock(return_value=generated)
                with patch.object(builder,"import_script",return_value=SimpleNamespace(build=build)) as imported,\
                     patch.object(builder.base,"load",side_effect=AssertionError("old sheet read")):
                    actual,_=builder.specialized(hero,src,2)
                self.assertEqual(actual.size,(columns*128,512))
                imported.assert_called_once_with(name);build.assert_called_once_with(src,None)

    def test_specialized_early_dispatch_and_selected_output_only(self):
        with TemporaryDirectory() as tmp:
            root=Path(tmp);manifests=root/"client/src/heroV2Manifests";manifests.mkdir(parents=True)
            out=root/"client/public/art/vayne-v2";out.mkdir(parents=True)
            path=manifests/"vayne.json"
            manifest={"id":"vayne","columns":32,"revision":"accepted","poses":{f"walk{i}":3+i for i in range(1,5)}}
            original=json.dumps(manifest)+"\n";path.write_text(original)
            hi=out/"detail.webp";hi.write_bytes(b"accepted HD")
            with patch.object(builder,"ROOT",root),\
                 patch.object(builder,"specialized",return_value=(atlas_fixture(32),3)),\
                 patch.object(builder,"build_standard",side_effect=AssertionError("generic path read")):
                builder.build("vayne")
            with Image.open(out/"atlas.png") as low:self.assertEqual(low.size,(4096,512))
            self.assertEqual(hi.read_bytes(),b"accepted HD")
            self.assertEqual(path.read_text(),original)
            accepted_low=(out/"atlas.png").read_bytes()
            with patch.object(builder,"ROOT",root),patch.object(builder,"specialized",return_value=(atlas_fixture(32,4),3)):
                builder.build("vayne",density=4,detail=True)
            with Image.open(hi) as detail:self.assertEqual(detail.size,(8192,1024))
            self.assertEqual((out/"atlas.png").read_bytes(),accepted_low)
            # Reject invalid dimensions before any accepted file is replaced.
            old=(out/"atlas.png").read_bytes()
            with patch.object(builder,"ROOT",root),patch.object(builder,"specialized",return_value=(atlas_fixture(12),3)):
                with self.assertRaisesRegex(ValueError,"disagree with manifest"):
                    builder.build("vayne")
            self.assertEqual((out/"atlas.png").read_bytes(),old)
            self.assertEqual(path.read_text(),original)

    def test_bulk_build_uses_current_manifests_and_vi_once(self):
        spec=importlib.util.spec_from_file_location("bulk_test",SCRIPTS/"build-all-hero-v2-sprites.py")
        bulk=importlib.util.module_from_spec(spec);spec.loader.exec_module(bulk)
        with TemporaryDirectory() as tmp:
            root=Path(tmp);manifests=root/"client/src/heroV2Manifests";manifests.mkdir(parents=True)
            for hero in ("akali","vayne"):
                (manifests/(hero+".json")).write_text(json.dumps({"id":hero}))
            for args,density,detail in (([],2,False),(["--detail"],4,True)):
                with self.subTest(detail=detail),patch.object(bulk,"ROOT",root),                     patch.object(bulk.builder,"build") as build,patch.object(sys,"argv",["bulk"]+args):
                    bulk.main()
                self.assertEqual([call.args for call in build.call_args_list],[("akali",),("vayne",),("vi",)])
                self.assertTrue(all(call.kwargs=={"density":density,"detail":detail} for call in build.call_args_list))
