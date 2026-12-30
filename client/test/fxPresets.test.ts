import {test} from 'node:test';
import assert from 'node:assert/strict';
import {FX_PRESETS,PARTICLE_BUDGET,TrailCadence,isVisibleFx,projectileTrail,frostBurst,isSolarImpact,solarBurst,isParticleImpact,impactBurst} from '../src/fx/fxPresets.ts';
import {luxRVisualLine} from '../src/luxRVisualLine.ts';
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
  assert.deepEqual(projectileTrail({...projectile,visual:'ashe_w'}),[]);
});
test('old fissure snapshots never replay bursts; fresh spots produce at most twelve ice shards',()=>{
  assert.deepEqual(frostBurst({...fissure,remaining:1.5}),[]);
  const burst=frostBurst(fissure);
  assert.equal(burst.reduce((n,e)=>n+e.count,0),12);
  assert.ok(burst.every(e=>Math.hypot(e.x-fissure.x,e.y-fissure.y)<fissure.radius));
});
test('Lux R only emits after damage event, points stay within the projected beam segment and budget',()=>{
  assert.equal(isSolarImpact({...beam,telegraph:true}),false);
  assert.deepEqual(solarBurst({...beam,telegraph:true}),[]);
  const particles=solarBurst(beam);
  assert.ok(particles.length>0);
  assert.equal(particles.reduce((sum,p)=>sum+p.count,0),24);
  const {start,dx,dy,length}=luxRVisualLine(beam)!;
  assert.ok(particles.every(p=>{const x=p.x-start.x,y=p.y-start.y;return (x*dx+y*dy)>0&&(x*dx+y*dy)<length**2&&Math.abs(x*dy-y*dx)/length<beam.radius!;}));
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

test('merged V2 impact dispatch keeps every hero particle family and rejects telegraphs',()=>{
  const events:VfxEvent[]=[
    {...beam,kind:'vi_r_slam'}, {...beam,kind:'malphite_e'},
    ...['annie_r','blitzcrank_r','braum_p','garen_r','jinx_r','leona_r','lux_e','maokai_e','morgana_r','pantheon_r','syndra_q','tryndamere_r','veigar_w','xinzhao_r'].map(visual=>({...beam,kind:'hero_area' as const,visual})),
    beam,
  ];
  for(const e of events){
    assert.ok(isParticleImpact(e), String(e.visual));
    const burst=impactBurst(e);assert.ok(burst.length>0,String(e.visual));
    assert.ok(burst.every(p=>p.preset in FX_PRESETS&&Number.isFinite(p.x)&&Number.isFinite(p.y)&&p.count>0));
    assert.ok(burst.reduce((total,p)=>total+p.count,0)<=32,String(e.visual));
    assert.equal(isParticleImpact({...e,telegraph:true}),false);
    assert.deepEqual(impactBurst({...e,telegraph:true}),[]);
  }
});
test('merged V2 projectile trails retain every projectile family on the registered palette',()=>{
  for(const visual of ['morgana_q','braum_q','braum_r','annie_q','jinx_w','jinx_r','jinx_rocket_aa','lux_q','lux_e_flight','lux_w','lux_w_return','syndra_e_sphere','syndra_r','syndra_w_sphere','veigar_q','veigar_r','maokai_r','pantheon_q_throw']){
    const trail=projectileTrail({...projectile,visual});
    assert.ok(trail.length>0,visual);
    assert.ok(trail.every(p=>p.preset in FX_PRESETS&&p.x<projectile.x&&p.y===projectile.y),visual);
  }
});
