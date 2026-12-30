import test from 'node:test';import assert from 'node:assert/strict';
import {impactBurst,isParticleImpact,projectileTrail} from '../src/fx/fxPresets.ts';
import type {VfxEvent,SnapshotProjectile} from '../src/protocol.ts';
test('Annie cone and summon particles derive from authority and exclude telegraphs',()=>{
 const e={kind:'hero_cone',visual:'annie_w',x:20,y:21,radius:100,angle:0,halfAngle:.7} as VfxEvent;
 assert.ok(isParticleImpact(e));const p=impactBurst(e);assert.equal(p.length,6);
 assert.ok(p.every(v=>Math.atan2(v.y-e.y+40,v.x-e.x)<=.7&&Math.atan2(v.y-e.y+40,v.x-e.x)>=-.7&&Math.hypot(v.x-e.x,v.y-e.y+40)<100));
 assert.deepEqual(impactBurst({...e,telegraph:true}),[]);
 assert.equal(impactBurst({...e,kind:'hero_area',visual:'annie_r'}).length,8);
});
test('Annie Q trail lies behind real projectile only',()=>{
 const q={id:'q',visual:'annie_q',x:0,y:0,vx:12,vy:0,radius:10} as SnapshotProjectile;
 assert.equal(projectileTrail(q).length,2);assert.ok(projectileTrail(q).every(v=>v.x<0));assert.deepEqual(projectileTrail({...q,vx:0}),[]);
});
