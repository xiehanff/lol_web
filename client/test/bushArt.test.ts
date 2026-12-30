import {test} from 'node:test';
import assert from 'node:assert/strict';
import {BushArt,bushOpacity,bushFoliageRuns} from '../src/bushArt.ts';
import type {MapConfig} from '../src/protocol.ts';

const bush={id:'frost-grass',x:120,y:50,w:340,h:140};

test('bush art opacity uses the unchanged inclusive server rectangle',()=>{
  for(const [x,y] of [[120,50],[460,190],[200,100]])assert.equal(bushOpacity(bush,x,y),.42);
  for(const [x,y] of [[119,100],[461,100],[250,49],[250,191]])assert.equal(bushOpacity(bush,x,y),.92);
});

test('foliage native sprites keep the exact region and share prepared textures',()=>{
  const map={bushes:[bush]} as MapConfig,view={left:0,right:1000,top:0,bottom:1000};
  let canvases=0,brushCalls=0,readbacks=0;
  const oldDocument=globalThis.document,art=new BushArt();
  const brush={fillStyle:'',fillRect(){brushCalls++;},save(){},restore(){},beginPath(){},rect(){},clip(){},getImageData(){readbacks++;}};
  try{
    Object.defineProperty(globalThis,'document',{configurable:true,value:{createElement(){canvases++;return{width:0,height:0,getContext:()=>brush};}}});
    const jobs=art.prepare(map),first=art.nativeSprites(map,0,0,0,view)[0];
    assert.equal(canvases,1,'one shared placeholder before preparation');
    assert.deepEqual([first.x,first.y,first.width,first.height,first.alpha],[120,50,340,140,.92]);
    assert.equal(art.nativeSprites(map,0,0,0,view)[0].image,first.image);
    jobs[0]();const prepared=art.nativeSprites(map,250,100,0,view)[0];
    assert.equal(canvases,2);assert.equal(readbacks,1);assert.ok(brushCalls>100);
    assert.equal(prepared.alpha,.42);assert.notEqual(prepared.image,first.image);
    const initial=brushCalls;
    for(let i=0;i<10;i++)assert.equal(art.nativeSprites(map,250,100,0,view)[0].image,prepared.image);
    assert.equal(canvases,2);assert.equal(brushCalls,initial);
    jobs[1]();jobs[2]();
    for(let i=1;i<30;i++)assert.equal(art.nativeSprites(map,0,0,i/3,view).length,1);
    assert.equal(canvases,4);assert.equal(readbacks,3);
    assert.deepEqual(art.nativeSprites(map,0,0,0,{left:600,right:900,top:0,bottom:1000}),[]);
    art.nativeSprites({...map},0,0,0,view);assert.equal(canvases,4,'equivalent map never generates foliage in render');
    art.prepare({...map})[0]();assert.equal(canvases,5);
  }finally{
    if(oldDocument===undefined)Reflect.deleteProperty(globalThis,'document');
    else Object.defineProperty(globalThis,'document',{configurable:true,value:oldDocument});
  }
});

test('foliage silhouette is deterministic, varies organically and never extends outside concealment',()=>{
  const w=170,h=70,runs=bushFoliageRuns(w,h,bush.id);
  assert.deepEqual(runs,bushFoliageRuns(w,h,bush.id));
  assert.notDeepEqual(runs,bushFoliageRuns(w,h,'another'));
  assert.ok(runs.length>50);
  for(const run of runs){
    assert.ok(run.x>0&&run.y>0&&run.x+run.width<=w&&run.y<h-1&&run.width>0);
  }
  const lefts=new Set(runs.map(run=>run.x));
  assert.ok(lefts.size>5,'silhouette must not be a repeated straight edge');
});
