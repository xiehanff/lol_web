import test from 'node:test';import assert from 'node:assert/strict';
import {impactBurst,isParticleImpact,projectileTrail} from '../src/fx/fxPresets.ts';
import type {VfxEvent,SnapshotProjectile} from '../src/protocol.ts';
test('Syndra cone particles have actual authoritative angle and bounded origins',()=>{
 const e={kind:'hero_cone',visual:'syndra_e',x:0,y:0,radius:100,angle:0,halfAngle:.7} as VfxEvent;
 assert.ok(isParticleImpact(e));const p=impactBurst(e);assert.equal(p.length,8);
 assert.ok(p.every(v=>Math.abs(Math.atan2(v.y,v.x))<=.7&&Math.hypot(v.x,v.y)<=100));
 assert.deepEqual(impactBurst({...e,telegraph:true}),[]);
});
test('Syndra pushed/volley/thrown spheres carry bounded native particle trails',()=>{
 for(const visual of ['syndra_e_sphere','syndra_r','syndra_w_sphere_throw']){
 const p={id:'q',visual,x:0,y:0,vx:10,vy:0,radius:17} as SnapshotProjectile;
 assert.ok(projectileTrail(p).length>0&&projectileTrail(p).every(v=>v.x<0));
 assert.deepEqual(projectileTrail({...p,vx:0}),[]);
 }
});
