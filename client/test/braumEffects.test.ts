import {test} from 'node:test';
import assert from 'node:assert/strict';
import {drawBraumShieldPlane,drawBraumStackBadge,drawBraumAura} from '../src/braumEffects.ts';
import {lineBridgeDistance} from '../src/aim.ts';
import type {SkillGeometry,SnapshotPlayer} from '../src/protocol.ts';

function recordingContext(){
  const calls:Array<[PropertyKey,...unknown[]]>=[];
  const ctx=new Proxy({} as CanvasRenderingContext2D,{
    get(_target,key){if(key==='createLinearGradient')return (...args:unknown[])=>{calls.push([key,...args]);return {addColorStop:(...s:unknown[])=>calls.push(['addColorStop',...s])};};return (...args:unknown[])=>{calls.push([key,...args]);};},
  });
  return {ctx,calls};
}
const geometry:SkillGeometry={kind:'cone',range:76,halfAngle:65*Math.PI/180,shieldOffset:44,shieldHalfWidth:56};
test('Braum shield preview and active line share authoritative geometry',()=>{
  for(const active of [false,true]){
    const {ctx,calls}=recordingContext();
    drawBraumShieldPlane(ctx,110,210,.75,geometry,active);
    assert.deepEqual(calls.find(c=>c[0]==='translate'),['translate',110,210]);
    assert.deepEqual(calls.find(c=>c[0]==='rotate'),['rotate',.75]);
    const axis=calls.findIndex(c=>c[0]==='moveTo'&&c[1]===44&&c[2]===-56);
    assert.ok(axis>=0);
    if(!active)assert.deepEqual(calls[axis+1],['lineTo',44,56]);
    if(active){
      assert.ok(calls.some(c=>c[0]==='quadraticCurveTo'&&Number(c[1])>64&&c[3]===44&&c[4]===56));
      assert.ok(calls.some(c=>c[0]==='addColorStop'&&String(c[2]).startsWith('rgba(')));
      assert.equal(calls.some(c=>c[0]==='setLineDash'),false);
    }
    assert.equal(calls[0][0],'save');assert.equal(calls.at(-1)?.[0],'restore');
  }
});
test('Braum E guard follows current position but keeps cast angle while walking',()=>{
  const {ctx,calls}=recordingContext();
  const p={championId:'braum',alive:true,radius:28,facing:2.5,skills:{E:{active:true,aimAngle:.75,geometry}}} as SnapshotPlayer;
  drawBraumAura(ctx,p,310,410,.2);
  assert.deepEqual(calls.find(c=>c[0]==='translate'),['translate',310,410]);
  assert.deepEqual(calls.find(c=>c[0]==='rotate'),['rotate',.75]);
  assert.equal(calls.some(c=>c[0]==='arc'),false); // no body-centered cone outline
  calls.length=0;
  p.skills.E.active=false;
  drawBraumAura(ctx,p,330,410,.3);
  assert.equal(calls.length,0);
});
test('Braum P drawing indicates only confirmed stacks and respects configurable maxStacks (L3)',()=>{
  for(const n of [undefined,0,1,3,8]){
    const {ctx,calls}=recordingContext();
    drawBraumStackBadge(ctx,2,3,n);
    if(!n){assert.equal(calls.length,0);continue;}
    // One backdrop rect and the illuminated square inside each earned diamond.
    assert.equal(calls.filter(c=>c[0]==='fillRect').length,1+Math.min(4,n));
    assert.equal(calls.filter(c=>c[0]==='beginPath').length,4);
  }
  const {ctx,calls}=recordingContext();
  drawBraumStackBadge(ctx,0,0,2,5);
  assert.equal(calls.filter(c=>c[0]==='beginPath').length,5);
  assert.equal(calls.filter(c=>c[0]==='fillRect').length,3);
});

test('lineBridgeDistance matches server Braum R edge clipping without zero truncation (H2)',()=>{
  const map={bridgeLeft:50,bridgeRight:5950,bridgeTop:180,bridgeBottom:980};
  assert.equal(lineBridgeDistance(map,3000,210,1,0,510,0),510);
  const len=Math.hypot(510,-1),d=lineBridgeDistance(map,3000,210,510/len,-1/len,510,0);
  assert.ok(Math.abs(d-510)<1e-6,`expected 510, got ${d}`);
  const out=lineBridgeDistance(map,3000,210,0,-1,510,0);
  assert.ok(Math.abs(out-30)<1e-6,`expected 30, got ${out}`);
});
