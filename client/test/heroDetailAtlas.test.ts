import test from 'node:test';
import assert from 'node:assert/strict';
import {syncDetailAtlases,heroDetailAtlas,type DetailSpec} from '../src/heroDetailAtlas.ts';
class MockImage {
  naturalWidth=0;naturalHeight=0;onload:(()=>void)|null=null;onerror:(()=>void)|null=null;src='';
  constructor(){images.push(this);}
  async decode(){}
  finish(spec:DetailSpec){this.naturalWidth=spec.cell*spec.columns;this.naturalHeight=spec.cell*4;this.onload?.();}
}
const images:MockImage[]=[];
const vi:DetailSpec={id:'vi',cell:256,columns:12,revision:'1'},ahri:DetailSpec={id:'ahri',cell:256,columns:12,revision:'1'};
test('selected detail atlas is deduplicated and late previous selection cannot replace it',async()=>{
  Object.defineProperty(globalThis,'Image',{value:MockImage,configurable:true});
  try{
    const first=syncDetailAtlases([vi]);assert.equal(syncDetailAtlases([vi]),first);
    const next=syncDetailAtlases([ahri]);assert.equal(images.length,2);
    images[1].finish(ahri);await next;images[0].finish(vi);await first;
    assert.ok(heroDetailAtlas('ahri'));assert.equal(heroDetailAtlas('vi'),undefined);
    await syncDetailAtlases([]);assert.equal(heroDetailAtlas('ahri'),undefined);
    const oversized={id:'garen',cell:4000,columns:20,revision:'1'} as const;
    await syncDetailAtlases([oversized]);assert.equal(images.length,2);
  }finally{delete (globalThis as {Image?:unknown}).Image;}
});
