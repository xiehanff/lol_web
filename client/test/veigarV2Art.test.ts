import test from 'node:test';import assert from 'node:assert/strict';
import {impactBurst,isParticleImpact,projectileTrail} from '../src/fx/fxPresets.ts';import type {VfxEvent,SnapshotProjectile} from '../src/protocol.ts';
test('Veigar W confirmed meteor explosion emits finite particles inside damage radius',()=>{
 const e={kind:'hero_area',visual:'veigar_w',x:0,y:0,radius:88} as VfxEvent;
 assert.ok(isParticleImpact(e));const p=impactBurst(e);assert.equal(p.length,8);assert.ok(p.every(x=>Math.hypot(x.x,x.y)<=88));
 assert.deepEqual(impactBurst({...e,telegraph:true}),[]);
});
test('Veigar actual Q and R projectile trails remain bounded',()=>{
 for(const visual of ['veigar_q','veigar_r']){const p={id:'q',visual,x:0,y:0,vx:10,vy:0,radius:17} as SnapshotProjectile;
 assert.equal(projectileTrail(p).length,2);assert.ok(projectileTrail(p).every(x=>x.x<0));assert.deepEqual(projectileTrail({...p,vx:0}),[]);}
});
