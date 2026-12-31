import test from 'node:test';
import assert from 'node:assert/strict';
import {loadAssetJobs,loadAssetImage} from '../src/assetLoading.ts';

test('asset loading is bounded, reports failures, and retries only failed resources at caller boundary',async()=>{
 let running=0,max=0;const progress:number[]=[];
 const result=await loadAssetJobs(Array.from({length:9},(_,i)=>({label:String(i),load:async()=>{
  running++;max=Math.max(max,running);await new Promise(r=>setTimeout(r,2));running--;return i!==4;
 }})),p=>progress.push(p.done),3);
 assert.equal(max,3);assert.equal(result.done,9);assert.deepEqual(result.failed,['4']);
 assert.deepEqual(progress,[0,1,2,3,4,5,6,7,8,9]);
});
test('image failure and invalid dimensions resolve false, then a fresh valid request can decode',async()=>{
 const saved=globalThis.Image;let mode='error';
 class MockImage{
  naturalWidth=128;naturalHeight=128;onload:any;onerror:any;decoded=false;
  set src(_url:string){queueMicrotask(()=>{if(mode==='error')this.onerror();else{if(mode==='wrong')this.naturalWidth=1;this.onload();}});}
  removeAttribute(){}
  async decode(){this.decoded=true;}
 }
 Object.assign(globalThis,{Image:MockImage});
 try{
  assert.equal(await loadAssetImage('/art/unit.webp',128,128),undefined);
  mode='wrong';assert.equal(await loadAssetImage('/art/unit.webp',128,128),undefined);
  mode='ok';const image=await loadAssetImage('/art/unit.webp',128,128);assert.equal((image as unknown as MockImage).decoded,true);
 }finally{Object.assign(globalThis,{Image:saved});}
});
