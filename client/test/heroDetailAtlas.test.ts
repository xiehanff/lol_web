import {ASSET_TIMEOUT_MS} from '../src/assetLoading.ts';
import test from 'node:test';
import assert from 'node:assert/strict';
import {syncDetailAtlases,heroDetailAtlas,setHeroDetailTextureLimit,type DetailSpec} from '../src/heroDetailAtlas.ts';
class MockImage {
  naturalWidth=0;naturalHeight=0;onload:(()=>void)|null=null;onerror:(()=>void)|null=null;src='';
  constructor(){images.push(this);}
  async decode(){}
  removeAttribute(name:string){if(name==='src')this.src='';}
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

test('rapid roster changes share two decode slots and reserve obsolete in-flight bytes',async()=>{
  images.length=0;
  const decoded:{done:()=>void;released:boolean}[]=[];
  Object.defineProperty(globalThis,'Image',{value:MockImage,configurable:true});
  Object.defineProperty(globalThis,'createImageBitmap',{configurable:true,value:()=>{
    const bitmap={done:()=>{},released:false};
    decoded.push(bitmap);
    return new Promise(resolve=>{bitmap.done=()=>resolve({close:()=>{bitmap.released=true;}});});
  }});
  const drain=()=>new Promise<void>(resolve=>setImmediate(resolve));
  const old=[{...vi,cell:512,columns:15},{...ahri,cell:512,columns:15}];
  const latest:DetailSpec[]=[{id:'garen',cell:512,columns:20,revision:'1'},{id:'lux',cell:512,columns:20,revision:'1'}];
  try{
    const original=syncDetailAtlases(old);
    images[0].finish(old[0]);images[1].finish(old[1]);await drain();
    assert.equal(decoded.length,2);
    for(const id of ['vayne','malphite','blitzcrank','ashe','annie','xinzhao','leesin','swain','lucian','missfortune','jinx','pantheon'] as const){
      void syncDetailAtlases([{...vi,id}]);
    }
    const done=syncDetailAtlases(latest);
    await original;
    assert.equal(images.length,2,'no obsolete roster starts another decode');
    decoded[0].done();await drain();
    assert.equal(decoded[0].released,true);
    assert.equal(images.length,3,'only the newest first hero starts');
    assert.match(images[2].src,/garen-v2/);
    images[2].finish(latest[0]);await drain();decoded[2].done();await drain();
    assert.ok(heroDetailAtlas('garen'));
    assert.equal(images.length,3,'60 MiB active + 80 MiB cached + 80 MiB queued would exceed budget');
    decoded[1].done();await drain();
    assert.equal(decoded[1].released,true);
    assert.equal(images.length,4);
    assert.match(images[3].src,/lux-v2/);
    images[3].finish(latest[1]);await drain();decoded[3].done();await done;
    assert.ok(heroDetailAtlas('lux'));
    assert.equal(heroDetailAtlas('vi'),undefined);
    await syncDetailAtlases([]);
    assert.equal(decoded[2].released,true);assert.equal(decoded[3].released,true);
  }finally{
    delete (globalThis as {Image?:unknown}).Image;
    delete (globalThis as {createImageBitmap?:unknown}).createImageBitmap;
  }
});

test('failed downloads release the slot and permit the latest selection to finish',async()=>{
  images.length=0;
  Object.defineProperty(globalThis,'Image',{value:MockImage,configurable:true});
  try{
    const job=syncDetailAtlases([vi,ahri]);
    images[0].onerror?.();images[1].finish(ahri);await job;
    assert.equal(heroDetailAtlas('vi'),undefined);assert.ok(heroDetailAtlas('ahri'));
    assert.equal(images.length,2,'no infinite retry on a failed asset');
    await syncDetailAtlases([]);
  }finally{delete (globalThis as {Image?:unknown}).Image;}
});

test('obsolete downloads are cancelled and a rapid return can retry the cancelled hero',async()=>{
  images.length=0;
  Object.defineProperty(globalThis,'Image',{value:MockImage,configurable:true});
  try{
    void syncDetailAtlases([vi]);
    void syncDetailAtlases([ahri]);
    const returned=syncDetailAtlases([vi]);
    await new Promise<void>(resolve=>setImmediate(resolve));
    assert.equal(images[0].src,'');assert.equal(images[1].src,'');
    assert.equal(images.length,3);
    images[2].finish(vi);await returned;
    assert.ok(heroDetailAtlas('vi'));
    await syncDetailAtlases([]);
  }finally{delete (globalThis as {Image?:unknown}).Image;}
});
test('decode timeout does not release the active slot before the bitmap promise settles',async(t)=>{
  images.length=0;
  const decoded:{done:()=>void;released:boolean}[]=[];
  t.mock.timers.enable({apis:['setTimeout']});
  Object.defineProperty(globalThis,'Image',{value:MockImage,configurable:true});
  Object.defineProperty(globalThis,'createImageBitmap',{configurable:true,value:()=>{
    const bitmap={done:()=>{},released:false};decoded.push(bitmap);
    return new Promise(resolve=>{bitmap.done=()=>resolve({close:()=>{bitmap.released=true;}});});
  }});
  const drain=()=>new Promise<void>(resolve=>setImmediate(resolve));
  try{
    void syncDetailAtlases([vi,ahri]);
    images[0].finish(vi);images[1].finish(ahri);await drain();
    const nextSpec:DetailSpec={...vi,id:'garen'};
    const done=syncDetailAtlases([nextSpec]);
    t.mock.timers.tick(ASSET_TIMEOUT_MS);
    await drain();
    assert.equal(images.length,2);
    decoded[0].done();await drain();
    assert.equal(decoded[0].released,true);
    assert.equal(images.length,3);
    images[2].finish(nextSpec);await drain();decoded[2].done();await done;
    assert.ok(heroDetailAtlas('garen'));
    decoded[1].done();await drain();assert.equal(decoded[1].released,true);
    await syncDetailAtlases([]);
  }finally{
    delete (globalThis as {Image?:unknown}).Image;
    delete (globalThis as {createImageBitmap?:unknown}).createImageBitmap;
    t.mock.timers.reset();
  }
});

test('actual GPU dimension limit skips oversized HD sheets and preserves exactly fitting atlases',async()=>{
  images.length=0;Object.defineProperty(globalThis,'Image',{value:MockImage,configurable:true});
  setHeroDetailTextureLimit(4096);
  try{
    const fit={...vi,columns:16},oversize:DetailSpec={...vi,id:'swain',columns:24};
    const done=syncDetailAtlases([oversize,fit]);
    assert.equal(images.length,1);assert.match(images[0].src,/vi-v2/);
    images[0].finish(fit);await done;assert.ok(heroDetailAtlas('vi'));assert.equal(heroDetailAtlas('swain'),undefined);
    await syncDetailAtlases([]);setHeroDetailTextureLimit(Infinity);
    const retry=syncDetailAtlases([oversize]);assert.equal(images.length,2);images[1].onerror?.();await retry;
    const again=syncDetailAtlases([oversize]);assert.equal(images.length,3);images[2].finish(oversize);await again;assert.ok(heroDetailAtlas('swain'));
    await syncDetailAtlases([]);
  }finally{setHeroDetailTextureLimit(Infinity);delete (globalThis as {Image?:unknown}).Image;}
});

test('battle background upgrade downloads a single low-priority atlas at a time',async()=>{
 images.length=0;Object.defineProperty(globalThis,'Image',{value:MockImage,configurable:true});
 try{
  const done=syncDetailAtlases([vi,ahri],true);
  assert.equal(images.length,1);
  assert.equal((images[0] as unknown as HTMLImageElement).fetchPriority,'low');
  images[0].finish(vi);await new Promise<void>(r=>setImmediate(r));assert.equal(images.length,2);
  assert.equal((images[1] as unknown as HTMLImageElement).fetchPriority,'low');
  images[1].finish(ahri);await done;assert.ok(heroDetailAtlas('vi')&&heroDetailAtlas('ahri'));
  await syncDetailAtlases([]);
 }finally{delete (globalThis as {Image?:unknown}).Image;}
});
