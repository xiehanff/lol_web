import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,readdirSync} from 'node:fs';
import {validHeroV2Manifest,type HeroV2Manifest} from '../src/heroV2Manifest.ts';
const root=new URL('../',import.meta.url);
test('all 25 V2 hero atlas dimensions match their registered metadata',()=>{
  const files=readdirSync(new URL('src/heroV2Manifests/',root)).filter(f=>f.endsWith('.json'));
  assert.equal(files.length,24);
  const ids=new Set<string>();
  for(const file of files){
    const m:HeroV2Manifest=JSON.parse(readFileSync(new URL('src/heroV2Manifests/'+file,root),'utf8'));
    assert.ok(validHeroV2Manifest(m),m.id);
    assert.ok(!ids.has(m.id),m.id);ids.add(m.id);
    const png=readFileSync(new URL('public/art/'+m.id+'-v2/atlas.png',root));
    assert.equal(png.toString('ascii',12,16),'IHDR',m.id);
    const cell=m.cellSize??64;
    assert.equal(png.readUInt32BE(16),m.columns*cell,m.id);
    assert.equal(png.readUInt32BE(20),4*cell,m.id);
  }
  const vi=readFileSync(new URL('public/art/vi-v2/atlas.png',root));
  assert.equal(vi.readUInt32BE(16),768);assert.equal(vi.readUInt32BE(20),256);
});
