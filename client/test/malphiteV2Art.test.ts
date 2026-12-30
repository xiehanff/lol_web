import test from 'node:test';
import assert from 'node:assert/strict';
import {malphiteBurst,isMalphiteImpact,impactBurst} from '../src/fx/fxPresets.ts';
import type {VfxEvent} from '../src/protocol.ts';
const e:VfxEvent={kind:'malphite_r_impact',x:200,y:100,radius:130};
test('Malphite native impact burst uses bounded authority geometry and finite particle budget',()=>{
  assert.ok(isMalphiteImpact(e));const b=impactBurst(e);assert.equal(b.length,8);
  assert.ok(b.every(p=>Math.hypot(p.x-e.x,p.y-e.y)<=e.radius!&&p.preset==='stoneChip'));
  assert.ok(b.reduce((n,p)=>n+p.count,0)<=24);
  assert.deepEqual(malphiteBurst({...e,telegraph:true}),[]);
  assert.deepEqual(malphiteBurst({...e,radius:0}),[]);
});
test('Malphite empowered cone starts only inside confirmed angular sector',()=>{
  const w={...e,kind:'malphite_w_cone' as const,angle:Math.PI/2,halfAngle:Math.PI/4};
  assert.ok(malphiteBurst(w).every(p=>Math.abs(Math.atan2(p.y-w.y,p.x-w.x)-w.angle)<=w.halfAngle));
});

import {eventPixelCues,projectilePixelCue,replacesLegacyBurst} from '../src/fx/pixelEffectRules';
import {dashPose} from '../src/dashMotionArt';
import type {SnapshotPlayer,SnapshotProjectile} from '../src/protocol';
test('R has body flash plus four debris accents at the actual landing, no foot-origin directional pillar',()=>{
  const cues=eventPixelCues(e);assert.equal(cues.length,6);
  assert.equal(cues[0].x,e.x);assert.equal(cues[0].y,e.y-36);
  assert.equal(cues[1].effect,'smoke_bomb');assert.ok(cues.slice(2).every(c=>c.effect==='ground_crack'&&Math.hypot(c.x-e.x,c.y-e.y)<e.radius!));
  assert.equal(replacesLegacyBurst(e),true);
  for(const dashProgress of [0,.1,.5,.9,1])assert.equal(dashPose({dashKind:'malphite_r',dashProgress} as SnapshotPlayer),'castR');
});
test('Q native rock uses exactly the already projected position',()=>{
  const p={visual:'malphite_q',radius:16,x:101,y:204,vx:650,vy:0} as SnapshotProjectile;
  const c=projectilePixelCue(p)!;assert.equal(c.effect,'rock_throw');assert.equal(c.x,p.x);assert.equal(c.y,p.y);
});

import {projectileVisualPoint} from '../src/projectileMuzzle';
test('Malphite Q descends continuously from body plane to targeted minion before the recorded impact',()=>{
 const base={id:'proj_1',kind:'malphite_q',visual:'malphite_q',team:'blue',ownerColor:'#fff',radius:16,
   x:1000,y:500,vx:650,vy:0,visualHeight:40,launch:{tick:10,x:1000,y:500,fromCaster:true,facing:0,
   distance:200,championId:'malphite',targetKind:'minion'}} as SnapshotProjectile;
 for(const traveled of [0,50,100,150,200]){
   const p=projectileVisualPoint({...base,x:1000+traveled},'malphite');
   assert.equal(p.x,1000+traveled);
   assert.ok(Math.abs(p.y-(500-40+(40-14)*traveled/200))<1e-7,'actual drawn rock must reach minion body, not hover at hero height');
   assert.equal(projectilePixelCue(p)?.y,p.y);
 }
});
