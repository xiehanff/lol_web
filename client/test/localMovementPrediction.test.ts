import {test} from 'node:test';
import assert from 'node:assert/strict';
import {LocalMovementPrediction} from '../src/localMovementPrediction.ts';
import type {MapConfig,SnapshotPlayer,SnapshotStructure} from '../src/protocol.ts';
const map={bridgeLeft:0,bridgeRight:1000,bridgeTop:0,bridgeBottom:1000} as MapConfig;
const p={x:100,y:100,z:0,radius:20,alive:true,anim:'idle',facing:0,stats:{ms:300}} as SnapshotPlayer;
const point={x:100,y:100,z:0};
test('immediate local walking before ack, capped prediction horizon and authoritative reconciliation',()=>{
 const predictor=new LocalMovementPrediction();
 predictor.observe({allowed:true,target:null},0,p);
 predictor.input({type:'move',x:900,y:100},1);
 const first=predictor.advance(1/60,p,map,[]);
 assert.ok(first.x>100);assert.equal(predictor.pose(p).anim,'walk');
 let last=first;
 for(let i=0;i<10;i++)last=predictor.advance(1/60,p,map,[]);
 assert.ok(last.x<=136);
 const moved={...p,x:110,anim:'walk' as const};
 predictor.observe({allowed:true,target:{x:900,y:100}},1,moved);
 assert.ok(predictor.advance(1/60,moved,map,[]).x<146);
 predictor.input({type:'stop'},2);
 const stop=predictor.advance(1/60,moved,map,[]);
 assert.equal(predictor.advance(1/60,moved,map,[]).x,stop.x);
 predictor.observe({allowed:true,target:null},2,{...moved,anim:'idle'});
 for(let i=0;i<12;i++)last=predictor.advance(1/60,{...moved,anim:'idle'},map,[]);
 assert.ok(Math.abs(last.x-110)<1);
});
test('never predicts through structures, crowd control, stale frames or teleport',()=>{
 const predictor=new LocalMovementPrediction();
 predictor.observe({allowed:true,target:null},0,p);
 predictor.input({type:'move',x:900,y:100},1);
 assert.deepEqual(predictor.advance(.1,p,map,[{x:140,y:100,radius:20,alive:true} as SnapshotStructure]),point);
 predictor.observe({allowed:false,target:null},1,p);
 assert.deepEqual(predictor.advance(.02,p,map,[]),point);
 predictor.observe({allowed:true,target:null},1,p);
 predictor.input({type:'move',x:900,y:100},2);
 assert.deepEqual(predictor.advance(.3,p,map,[]),point);
 const teleported={...p,x:800};
 predictor.observe({allowed:true,target:null},2,teleported);
 assert.deepEqual(predictor.advance(.02,teleported,map,[]),{x:800,y:100,z:0});
});

test('leaving prediction settles toward latest authority instead of jumping back to remote history',()=>{
 const me={...p,x:200,stats:{...p.stats,ms:260},anim:'walk' as const};
 for(const trigger of ['attack','cast','structure','stun','stale']){
  const predictor=new LocalMovementPrediction();
  predictor.observe({allowed:true,target:{x:900,y:100}},0,me);
  let shown=point;
  for(let i=0;i<12;i++)shown=predictor.advance(1/60,me,map,[]);
  const before=shown.x;
  if(trigger==='attack'||trigger==='cast')predictor.input({type:trigger},1);
  if(trigger==='stun')predictor.observe({allowed:false,target:null},0,{...me,anim:'idle',statuses:[{kind:'stun'}]});
  if(trigger==='stale')predictor.advance(.05,me,map,[]);
  const buildings=trigger==='structure'?[{x:273,y:100,radius:20,alive:true} as SnapshotStructure]:[];
  const dt=trigger==='stale'?.02:1/60;
  shown=predictor.advance(dt,me,map,buildings);
  assert.ok(shown.x>=me.x&&shown.x<before,trigger+': '+shown.x);
  assert.ok(before-shown.x<15,trigger+': '+(before-shown.x));
 }
});
test('authoritative dash, death and respawn bypass cosmetic corrections',()=>{
 const predictor=new LocalMovementPrediction();
 predictor.observe({allowed:true,target:{x:900,y:100}},0,p);
 predictor.advance(.08,p,map,[]);
 const dash={...p,x:155,anim:'dash' as const,dashKind:'hero_dash' as const};
 predictor.observe({allowed:false,target:null},1,dash);
 assert.equal(predictor.advance(1/60,dash,map,[]).x,155);
 const dead={...dash,alive:false};predictor.observe({allowed:false,target:null},1,dead);
 assert.equal(predictor.advance(1/60,dead,map,[]).x,155);
 const revived={...p,x:800};predictor.observe({allowed:true,target:null},1,revived);
 assert.equal(predictor.advance(1/60,revived,map,[]).x,800);
});
