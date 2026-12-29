import {test} from 'node:test';
import assert from 'node:assert/strict';
import {BushArt,bushOpacity,bushFoliageRuns} from '../src/bushArt.ts';
import type {MapConfig} from '../src/protocol.ts';

const bush={id:'frost-grass',x:120,y:50,w:340,h:140};

test('bush art opacity uses the unchanged inclusive server rectangle',()=>{
  for(const [x,y] of [[120,50],[460,190],[200,100]])assert.equal(bushOpacity(bush,x,y),.42);
  for(const [x,y] of [[119,100],[461,100],[250,49],[250,191]])assert.equal(bushOpacity(bush,x,y),.92);
});

test('foliage cache draws exactly the region at native bounds, without rebuilding every frame',()=>{
  const map={bushes:[bush]} as MapConfig;
  let canvases=0,brushCalls=0,copies=0,fallbacks=0,readbacks=0;
  const draws:{alpha:number;rect:number[]}[]=[];
  const oldDocument=globalThis.document;
  const art=new BushArt();
  const brush={fillStyle:'',fillRect(){brushCalls++;},save(){},restore(){},beginPath(){},rect(){},clip(){},getImageData(){readbacks++;}};
  const originalCtx={
    imageSmoothingEnabled:true,globalAlpha:1,savedAlpha:1,
    save(){this.savedAlpha=this.globalAlpha;},
    restore(){this.globalAlpha=this.savedAlpha;},
    fillRect(){fallbacks++;},
    drawImage(_:unknown,...rect:number[]){copies++;draws.push({alpha:this.globalAlpha,rect});},
  };
  try{
    Object.defineProperty(globalThis,'document',{configurable:true,value:{
      createElement(){
        canvases++;
        return {width:0,height:0,getContext:()=>brush};
      },
    }});
    const ctx=originalCtx as unknown as CanvasRenderingContext2D;
    const jobs=art.prepare(map);
    art.draw(ctx,map,0,0,0);assert.equal(canvases,0);assert.equal(fallbacks,1);
    jobs[0]();art.draw(ctx,map,0,0,0);
    assert.equal(canvases,1);assert.equal(readbacks,1);
    assert.ok(brushCalls>100);
    const initial=brushCalls;
    for(let i=0;i<10;i++)art.draw(ctx,map,250,100,0);
    assert.equal(canvases,1);assert.equal(brushCalls,initial);
    // The render loop uses the neutral image until background jobs complete.
    jobs[1]();jobs[2]();
    // Several seconds traverse all three cached wind positions.
    for(let i=1;i<30;i++)art.draw(ctx,map,0,0,i/3);
    assert.equal(canvases,3);assert.equal(copies,40);assert.equal(readbacks,3);
    assert.deepEqual(draws[0],{alpha:.92,rect:[120,50,340,140]});
    assert.deepEqual(draws[1],{alpha:.42,rect:[120,50,340,140]});
    assert.deepEqual(draws[39],{alpha:.92,rect:[120,50,340,140]});
    assert.equal(originalCtx.globalAlpha,1);
    art.draw(ctx,{...map},0,0,0);
    assert.equal(canvases,3,'equivalent battle map never generates textures in render');
    const replaced=art.prepare({...map});replaced[0]();assert.equal(canvases,4);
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
