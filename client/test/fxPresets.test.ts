import {test} from 'node:test';
import assert from 'node:assert/strict';
import {FX_PRESETS,PARTICLE_BUDGET,TrailCadence,isVisibleFx,projectileTrail,frostBurst,isSolarImpact,solarBurst} from '../src/fx/fxPresets.ts';
import type {SnapshotProjectile,SnapshotZone,VfxEvent} from '../src/protocol';
const projectile:SnapshotProjectile={id:'p1',team:'blue',kind:'hero_skillshot',visual:'morgana_q',ownerColor:'#eee',x:100,y:50,vx:504,vy:0,radius:17};
const fissure:SnapshotZone={id:'z1',visual:'braum_r_fissure',team:'blue',color:'#a5e6ff',x:100,y:100,radius:55,remaining:2.35,duration:2.4};
const beam:VfxEvent={id:2,kind:'hero_line',visual:'lux_r',x:100,y:400,x2:1100,y2:400,radius:38};
test('trail is emitted behind current rendered projectile, not the target or future trajectory',()=>{
  const trail=projectileTrail(projectile);
  assert.equal(trail.reduce((sum,e)=>sum+e.count,0),4);
  assert.ok(trail.every(e=>e.x<projectile.x&&e.y===projectile.y&&Math.abs(Math.abs(e.angle)-180)<1e-6));
  const reverse=projectileTrail({...projectile,visual:'braum_r',vx:-560});
  assert.equal(reverse.reduce((sum,e)=>sum+e.count,0),4);assert.ok(reverse.every(e=>e.x>projectile.x));
  assert.deepEqual(projectileTrail({...projectile,vx:0}),[]);
  assert.deepEqual(projectileTrail({...projectile,visual:'lux_q'}),[]);
});
test('old fissure snapshots never replay bursts; fresh spots produce at most twelve ice shards',()=>{
  assert.deepEqual(frostBurst({...fissure,remaining:1.5}),[]);
  const burst=frostBurst(fissure);
  assert.equal(burst.reduce((n,e)=>n+e.count,0),12);
  assert.ok(burst.every(e=>Math.hypot(e.x-fissure.x,e.y-fissure.y)<fissure.radius));
});
test('Lux R only emits after damage event, points stay within authoritative segment and budget',()=>{
  assert.equal(isSolarImpact({...beam,telegraph:true}),false);
  assert.deepEqual(solarBurst({...beam,telegraph:true}),[]);
  const particles=solarBurst(beam);
  assert.ok(particles.length>0);
  assert.equal(particles.reduce((sum,p)=>sum+p.count,0),24);
  assert.ok(particles.every(p=>p.x>beam.x&&p.x<beam.x2!&&Math.abs(p.y-beam.y)<beam.radius!));
  assert.deepEqual(solarBurst({...beam,x2:beam.x,y2:beam.y}),[]);
});
test('cadence drops stale IDs and never emits catch-up bursts after a stall',()=>{
  const cadence=new TrailCadence();
  assert.ok(cadence.allow('a',0,.1));assert.equal(cadence.allow('a',.05,.1),false);
  assert.ok(cadence.allow('a',9,.1));assert.equal(cadence.allow('a',9,.1),false);
  cadence.retain(new Set(['b']));assert.ok(cadence.allow('a',9,.1));
  cadence.reset();assert.ok(cadence.allow('a',0,.1));
});
test('offscreen culling and short lifetimes cap cosmetic workload',()=>{
  const bounds={left:100,top:100,right:500,bottom:400};
  assert.equal(isVisibleFx({x:50,y:200},bounds),false);
  assert.equal(isVisibleFx({x:52,y:200},bounds),true);
  assert.equal(isVisibleFx({x:250,y:461},bounds),false);
  assert.deepEqual(PARTICLE_BUDGET,{low:120,medium:240,high:480});
  assert.ok(Object.values(FX_PRESETS).every(p=>p.life[1]<=500&&p.life[0]>0));
});
