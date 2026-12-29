import {test} from 'node:test';
import assert from 'node:assert/strict';
import {landingProgress} from '../src/castProgress.ts';
import {aerialLanding} from '../src/aim.ts';
import type {MapConfig,SnapshotPlayer,SnapshotStructure} from '../src/protocol';

const player=(state:Partial<SnapshotPlayer['skills']['R']>,championId:SnapshotPlayer['championId']='pantheon',alive=true)=>
  ({championId,alive,skills:{R:state}} as Pick<SnapshotPlayer,'championId'|'alive'|'skills'>);

test('Pantheon R landing bar comes from authority and decreases with the timer',()=>{
  const full=landingProgress(player({active:true,activeTimer:1.45,activeDuration:1.45}));
  assert.match(full,/1\.5s/);assert.match(full,/width:100\.00%/);
  const half=landingProgress(player({active:true,activeTimer:.725,activeDuration:1.45}));
  assert.match(half,/0\.8s/);assert.match(half,/width:50\.00%/);
  assert.match(landingProgress(player({active:true,activeTimer:.03,activeDuration:1.45})),/0\.1s/);
});
test('landing, interruption, death and other heroes hide the cast bar',()=>{
  const state={active:true,activeTimer:.7,activeDuration:1.45};
  assert.equal(landingProgress(player({...state,active:false})), '');
  assert.equal(landingProgress(player({...state,activeTimer:0})), '');
  assert.equal(landingProgress(player(state,'pantheon',false)), '');
  assert.equal(landingProgress(player(state,'lux')), '');
  assert.equal(landingProgress(player({...state,activeTimer:NaN})), '');
});
test('Pantheon R aerial landing preview leaps over intermediate turrets and stays within range',()=>{
  const map={bridgeLeft:50,bridgeRight:5950,bridgeTop:180,bridgeBottom:980} as MapConfig;
  const structures=[
    {id:'red_turret',alive:true,x:4300,y:580,radius:38},
    {id:'red_inner_turret',alive:true,x:4810,y:580,radius:38},
  ] as SnapshotStructure[];
  const caster={x:2610,y:580,radius:25,facing:0} as SnapshotPlayer;
  const pt=aerialLanding(map,structures,caster,{x:4820,y:580},{kind:'ground',range:2200,radius:180});
  assert.ok(pt.x>4338,'must leap over the intermediate outer turret');
  assert.ok(Math.abs(pt.x-(4810-38-25))<1e-6,`expected 4747, got ${pt.x}`);
  assert.ok(Math.hypot(pt.x-caster.x,pt.y-caster.y)<=2200+1e-6);
});
