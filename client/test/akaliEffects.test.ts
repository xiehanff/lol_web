import {test} from 'node:test';
import assert from 'node:assert/strict';
import {drawAkaliRing,drawAkaliAura,drawAkaliBurst} from '../src/akaliEffects.ts';
import type {SnapshotPlayer,SnapshotZone} from '../src/protocol.ts';

function recordingContext(){
  const calls:Array<[PropertyKey,...unknown[]]>=[];
  const ctx=new Proxy({} as CanvasRenderingContext2D,{
    get(_target,key){return (...args:unknown[])=>{
      calls.push([key,...args]);
      if(key==='createRadialGradient')return {addColorStop(){}};
    };},
  });
  return {ctx,calls};
}
test('Akali ring shows outward chevrons only to owner, and subtle boundary rings to allies/enemies',()=>{
  const z={visual:'akali_ring',ownerId:'p1',team:'blue',x:120,y:200,radius:215,remaining:2,duration:4} as SnapshotZone;
  const own=recordingContext();
  assert.equal(drawAkaliRing(own.ctx,z,0,{playerId:'p1',team:'blue'}),true);
  const circles=own.calls.filter(c=>c[0]==='arc');
  assert.ok(circles.every(([,x,y,r])=>x===120&&y===200&&Number(r)<=215));
  assert.deepEqual(circles.at(-1),['arc',120,200,215,-Math.PI/2,Math.PI/2]);
  assert.equal(own.calls.filter(c=>c[0]==='rotate').length,8);
  assert.equal(own.calls.at(-1)?.[0],'restore');
  for(const viewer of [{playerId:'p2',team:'blue' as const},{playerId:'p3',team:'red' as const}]){
    const other=recordingContext();
    assert.equal(drawAkaliRing(other.ctx,z,0,viewer),true);
    assert.equal(other.calls.filter(c=>c[0]==='rotate').length,0);
    assert.equal(other.calls.filter(c=>c[0]==='fill').length,0);
    assert.ok(other.calls.some(c=>c[0]==='setLineDash'));
    assert.equal(other.calls.at(-1)?.[0],'restore');
  }
});
test('Akali aura draws only for alive, armed Akali, not ring-only or other champions',()=>{
  for(const [championId,alive,passiveActive] of [
    ['akali',true,false],['akali',false,true],['masteryi',true,true],['akali',true,true],
  ]){
    const {ctx,calls}=recordingContext();
    const p={championId,alive,radius:18,skills:{passiveActive}} as SnapshotPlayer;
    drawAkaliAura(ctx,p,{x:310,y:420},.2);
    if(championId==='akali'&&alive&&passiveActive){
      assert.ok(calls.some(c=>c[0]==='arc'&&c[1]===310&&c[2]===420));
      assert.equal(calls.at(-1)?.[0],'restore');
    }else assert.equal(calls.length,0);
  }
});
test('Akali ready and hit bursts use specific visuals without drawing generic skill AoE',()=>{
  for(const visual of ['akali_p_ready','akali_p_hit','akali_q']){
    const {ctx,calls}=recordingContext();
    const handled=drawAkaliBurst(ctx,{visual,x:12,y:23,radius:40},.3);
    if(visual==='akali_q'){
      assert.equal(handled,false);assert.equal(calls.length,0);
    }else{
      assert.equal(handled,true);
      assert.deepEqual(calls[1],['translate',12,23]);
      assert.ok(calls.filter(c=>c[0]==='arc').every(c=>Number(c[3])<=28));
      assert.equal(calls.at(-1)?.[0],'restore');
    }
  }
});

test('Akali Q weapon fan starts on the center line, preserves radius and aim in all four directions',async()=>{
  const {drawAkaliV2Cast,akaliQBladeTip}=await import('../src/akaliV2Effects.ts');
  const expected=[[0,250,139],[Math.PI/2,150,177],[-Math.PI/2,123,6],[Math.PI,14,147]];
  for(const [angle,x,y] of expected){
    const tip=akaliQBladeTip(angle);
    assert.deepEqual(tip,{x:(x/256-.5)*92,y:(y/256-.91)*92+4});
    const {ctx,calls}=recordingContext();
    assert.equal(drawAkaliV2Cast(ctx,{kind:'hero_cone',visual:'akali_q',x:800,y:600,radius:145,halfAngle:.5,angle},0),true);
    assert.deepEqual(calls.filter(c=>c[0]==='translate').slice(0,2),[['translate',800,600],['translate',0,-40]]);
    assert.deepEqual(calls.find(c=>c[0]==='rotate'),['rotate',angle]);
    assert.ok(calls.some(c=>c[0]==='arc'&&c[3]===145&&c[4]===-.5&&c[5]===.5));
  }
});
