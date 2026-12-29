import {test} from 'node:test';
import assert from 'node:assert/strict';
import {drawViDashAim,drawViEmpowerAim,drawViTargetLock} from '../src/viV2Indicators.ts';
import {drawViV2Aura,drawViV2Burst,drawViV2DashTrail,drawViV2StackBadge} from '../src/viV2Effects.ts';
import {impactBurst,isParticleImpact,viBurst} from '../src/fx/fxPresets.ts';
import type {ActiveVfx,InterpPos} from '../src/renderer';
import type {SnapshotPlayer,VfxEvent} from '../src/protocol';

function recorder(){
  const calls:Array<[PropertyKey,...unknown[]]>=[];
  const ctx=new Proxy({globalAlpha:1} as CanvasRenderingContext2D,{
    get(target,key){if(key==='globalAlpha')return target.globalAlpha;if(key==='createRadialGradient'||key==='createLinearGradient')return (...args:unknown[])=>{calls.push([key,...args]);return {addColorStop(){}};};return (...args:unknown[])=>calls.push([key,...args]);},
  });
  return {ctx,calls};
}
test('Q preview has exact clipped corridor, endpoint and current charge distance',()=>{
  const {ctx,calls}=recorder();
  drawViDashAim(ctx,{origin:{x:10,y:20},angle:.3,max:377,requested:377,length:130,halfWidth:35.52,charge:.99});
  assert.ok(calls.some(c=>JSON.stringify(c)===JSON.stringify(['strokeRect',0,-35.52,130,71.04])));
  assert.ok(calls.some(c=>JSON.stringify(c)===JSON.stringify(['lineTo',377,0])));
  assert.ok(calls.some(c=>JSON.stringify(c)===JSON.stringify(['moveTo',130,-35.52])));
  assert.ok(calls.some(c=>JSON.stringify(c)===JSON.stringify(['lineTo',130,35.52])));
  assert.ok(calls.some(c=>c[0]==='fillText'&&c[1]==='99% · 130/377'));
  assert.equal(calls.filter(c=>c[0]==='save').length,calls.filter(c=>c[0]==='restore').length);
});
test('Q point-blank contact draws blocked endpoint without false corridor',()=>{
  const {ctx,calls}=recorder();
  drawViDashAim(ctx,{origin:{x:10,y:20},angle:0,max:130,requested:130,length:0,halfWidth:35,charge:0});
  assert.ok(!calls.some(c=>c[0]==='strokeRect'&&c[1]===0));
  assert.ok(calls.some(c=>JSON.stringify(c)===JSON.stringify(['lineTo',130,0])));
});
test('E impact preview starts at selected target, uses exact cone dimensions',()=>{
  const {ctx,calls}=recorder();
  drawViEmpowerAim(ctx,{caster:{x:10,y:30},origin:{x:80,y:50},angle:.25,attackRange:80,range:240,halfAngle:Math.PI/8});
  assert.ok(calls.some(c=>c[0]==='arc'&&c[1]===10&&c[2]===30&&c[3]===80));
  assert.ok(calls.some(c=>c[0]==='translate'&&c[1]===80&&c[2]===50));
  assert.ok(calls.some(c=>c[0]==='arc'&&c[3]===240&&c[4]===-Math.PI/8&&c[5]===Math.PI/8));
});
test('R lock draws selected enemy only, out of range and invalid target are distinct',()=>{
  for(const valid of [true,false]){
    const {ctx,calls}=recorder();
    drawViTargetLock(ctx,{caster:{x:10,y:20},target:{x:300,y:40},radius:28,valid,inRange:false});
    assert.ok(calls.some(c=>c[0]==='fillText'&&c[1]===(valid?'R 超出范围':'R 仅敌方英雄')));
    assert.equal(calls.some(c=>c[0]==='lineTo'&&c[1]===300&&c[2]===40),valid);
  }
});
const vi={championId:'vi',alive:true,radius:24,facing:.2,viQCharge:null,viPassiveShieldActive:false,viEEmpowered:false,viWAsBuff:0} as unknown as SnapshotPlayer;
const ip={x:100,y:200,z:0} as InterpPos;
test('active cues and dash trail exist only in confirmed Vi state',()=>{
  const {ctx,calls}=recorder();
  drawViV2Aura(ctx,vi,ip,1);
  assert.equal(calls.length,0);
  drawViV2Aura(ctx,{...vi,championId:'lux',viEEmpowered:true},ip,1);
  assert.equal(calls.length,0);
  drawViV2Aura(ctx,{...vi,viPassiveShieldActive:true,viEEmpowered:true},ip,1);
  assert.ok(calls.length>0);
  assert.equal(calls[0][0],'save');assert.equal(calls.at(-1)?.[0],'restore');
  calls.length=0;
  assert.equal(drawViV2DashTrail(ctx,{...vi,dashKind:'knockback'},ip,1),false);
  assert.equal(calls.length,0);
  assert.equal(drawViV2DashTrail(ctx,{...vi,dashKind:'vi_q',dashProgress:.3},ip,1),true);
  assert.ok(calls.length>0);
});
test('W ground badge renders precisely confirmed stack count',()=>{
  for(const stacks of [0,1,2]){
    const {ctx,calls}=recorder();drawViV2StackBadge(ctx,20,30,stacks);
    assert.equal(calls.filter(c=>c[0]==='fillRect').length,stacks);
    if(stacks===0)assert.equal(calls.length,0);
  }
});
const burst:ActiveVfx={kind:'vi_e_cone',x:100,y:200,angle:.5,halfAngle:Math.PI/8,radius:240,color:'#999',life:.2,maxLife:.34};
test('E effect clips to exact authority cone, unrelated events untouched',()=>{
  const {ctx,calls}=recorder();
  assert.equal(drawViV2Burst(ctx,{...burst,kind:'hero_area'},.3),false);
  assert.equal(calls.length,0);
  assert.equal(drawViV2Burst(ctx,burst,.3),true);
  assert.ok(calls.some(c=>c[0]==='translate'&&c[1]===100&&c[2]===200));
  assert.ok(calls.some(c=>c[0]==='rotate'&&c[1]===.5));
  assert.ok(calls.some(c=>c[0]==='arc'&&c[3]===240&&c[4]===-Math.PI/8&&c[5]===Math.PI/8));
  assert.ok(calls.some(c=>c[0]==='clip'));
  assert.equal(calls.at(-1)?.[0],'restore');
});
test('native Vi particles use confirmed event center, radius, and bounded count',()=>{
  const kinds=['vi_q_hit','vi_q_blocked','vi_w_proc','vi_shield','vi_r_slam','vi_e_cone'] as const;
  for(const kind of kinds){
    const event:VfxEvent={id:1,kind,x:50,y:30,radius:42,angle:.5,halfAngle:Math.PI/8};
    assert.equal(isParticleImpact(event),true);
    const em=viBurst(event);
    assert.ok(em.length>0&&em.reduce((n,e)=>n+e.count,0)<=32);
    assert.ok(em.every(e=>Math.hypot(e.x-event.x,e.y-event.y)<42));
    assert.deepEqual(impactBurst(event),em);
    assert.deepEqual(viBurst({...event,telegraph:true}),[]);
    assert.deepEqual(viBurst({...event,radius:0}),[]);
    if(kind==='vi_e_cone')assert.ok(em.every(e=>Math.abs(e.angle*Math.PI/180-.5)<Math.PI/8));
  }
  assert.equal(isParticleImpact({id:1,kind:'hit',x:0,y:0,radius:20}),false);
});
