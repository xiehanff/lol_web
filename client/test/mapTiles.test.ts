import {test} from 'node:test';
import assert from 'node:assert/strict';
import {MapTiles,visibleMapTiles,TILE_WORLD,TILE_VARIANTS} from '../src/mapTiles.ts';
import {bridgeSlabs} from '../src/bridgeDepthArt.ts';
test('map length does not increase visible tile count or number of unique rasters',()=>{
  const short=visibleMapTiles(50,7150,1500,3300),long=visibleMapTiles(50,71500,1500,3300);
  assert.deepEqual(short,long);assert.ok(long.length<=4);assert.ok(long.every(t=>t.index<TILE_VARIANTS));
  const all=visibleMapTiles(50,7150,0,7200);assert.equal(new Set(all.map(t=>t.index)).size,TILE_VARIANTS);
  assert.equal(all.at(-1)!.x+all.at(-1)!.width,7150);assert.equal(all[0].x,50);
  for(let i=1;i<all.length;i++)assert.equal(all[i].x,all[i-1].x+all[i-1].width);
});
test('tile enumeration clips empty and exact-boundary views',()=>{
  assert.deepEqual(visibleMapTiles(50,7150,0,50),[]);
  assert.deepEqual(visibleMapTiles(50,7150,7150,7300),[]);
  assert.deepEqual(visibleMapTiles(50,7150,50+TILE_WORLD,50+2*TILE_WORLD),[{index:1,x:50+TILE_WORLD,width:TILE_WORLD}]);
});
test('adjacent terrain variants have identical vertical paving boundary vertices',()=>{
  const b={left:0,right:412,top:90,bottom:490,worldW:412,worldH:580};
  const edge=(variant:number,x:number)=>[...new Set(bridgeSlabs(b,variant).flat().filter(p=>p.x===x).map(p=>p.y))].sort((a,b)=>a-b);
  assert.deepEqual(edge(0,412),edge(1,0));assert.deepEqual(edge(1,412),edge(2,0));
});

test('opaque terrain redraw covers uncovered camera margins without a full canvas clear',()=>{
  const fills:number[][]=[];
  const ctx={save(){},restore(){},fillRect(...v:number[]){fills.push(v);}} as unknown as CanvasRenderingContext2D;
  const map={worldW:100,worldH:100,bridgeLeft:10,bridgeRight:90,bridgeTop:25,bridgeBottom:75} as any;
  const tiles=new MapTiles();
  tiles.draw(ctx,map,{x:-10,y:-20,width:130,height:140});
  assert.deepEqual(fills.slice(0,4),[[-10,-20,130,20],[-10,100,130,20],[-10,0,10,100],[100,0,20,100]]);
  fills.length=0;
  tiles.draw(ctx,map,{x:200,y:200,width:80,height:80});
  assert.deepEqual(fills,[[200,200,80,80]]);
});