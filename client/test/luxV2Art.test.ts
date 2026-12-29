import test from 'node:test';
import assert from 'node:assert/strict';
import {impactBurst,isParticleImpact,projectileTrail} from '../src/fx/fxPresets.ts';
import type {VfxEvent,SnapshotProjectile} from '../src/protocol.ts';
const effect=(visual:string,extra:Partial<VfxEvent>={}):VfxEvent=>({kind:'hero_area',visual,x:15,y:10,radius:90,...extra});
test('Lux solar particles originate inside confirmed area and stay bounded',()=>{
  for(const v of ['lux_p','lux_w','lux_e']){
    const e=effect(v);assert.ok(isParticleImpact(e));const burst=impactBurst(e);assert.ok(burst.length>0&&burst.length<=8);
    assert.ok(burst.every(p=>Math.hypot(p.x-e.x,p.y-e.y)<=e.radius!&&p.count===2));
  }
  const tele=effect('lux_e',{telegraph:true});assert.equal(isParticleImpact(tele),false);assert.deepEqual(impactBurst(tele),[]);
});
test('Lux projectile trails consume only authoritative projectiles',()=>{
  for(const v of ['lux_q','lux_w','lux_w_return','lux_e_flight']){
    const p={id:'1',visual:v,x:100,y:100,vx:100,vy:0,radius:10} as SnapshotProjectile;
    assert.ok(projectileTrail(p).every(e=>e.x<100&&e.y===100));assert.ok(projectileTrail(p).length>0);
    assert.deepEqual(projectileTrail({...p,vx:0}),[]);
  }
});
