import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,readdirSync} from 'node:fs';
import {validHeroV2Manifest,heroV2NativeCell,type HeroV2Manifest} from '../src/heroV2Manifest.ts';
import {DETAIL_DENSITY} from '../src/heroDetailAtlas.ts';
const root=new URL('../',import.meta.url);
function assertDetail(id:string,cell:number,columns:number){
  const webp=readFileSync(new URL('public/art/'+id+'-v2/detail.webp',root));
  assert.equal(webp.toString('ascii',0,4),'RIFF',id);assert.equal(webp.toString('ascii',8,12),'WEBP',id);
  assert.equal(webp.toString('ascii',12,16),'VP8L',id);assert.equal(webp[20],0x2f,id);
  const bits=webp.readUInt32LE(21);
  assert.equal((bits&0x3fff)+1,cell*DETAIL_DENSITY*columns,id);
  assert.equal(((bits>>>14)&0x3fff)+1,4*cell*DETAIL_DENSITY,id);
}
test('all 26 V2 hero atlas dimensions match their registered metadata',()=>{
  const files=readdirSync(new URL('src/heroV2Manifests/',root)).filter(f=>f.endsWith('.json'));
  assert.equal(files.length,25);
  const ids=new Set<string>();
  for(const file of files){
    const m:HeroV2Manifest=JSON.parse(readFileSync(new URL('src/heroV2Manifests/'+file,root),'utf8'));
    assert.ok(validHeroV2Manifest(m),m.id);
    assert.ok(!ids.has(m.id),m.id);ids.add(m.id);
    const png=readFileSync(new URL('public/art/'+m.id+'-v2/atlas.png',root));
    assert.equal(png.toString('ascii',12,16),'IHDR',m.id);
    const cell=heroV2NativeCell(m);
    assert.equal(png.readUInt32BE(16),m.columns*cell,m.id);
    assert.equal(png.readUInt32BE(20),4*cell,m.id);
    assertDetail(m.id,m.cellSize??64,m.columns);
  }
  const vi=readFileSync(new URL('public/art/vi-v2/atlas.png',root));
  assert.equal(vi.readUInt32BE(16),12*heroV2NativeCell({}));assert.equal(vi.readUInt32BE(20),4*heroV2NativeCell({}));
  assertDetail('vi',64,12);
});
