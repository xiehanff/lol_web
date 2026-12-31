import test from 'node:test';
import assert from 'node:assert/strict';
import {eventPixelCues,projectilePixelCue,pixelDirection,zonePixelCue,replacesLegacyBurst} from '../src/fx/pixelEffectRules';
import type {VfxEvent,SnapshotProjectile,SnapshotZone} from '../src/protocol';
import atlas from '../src/fx/pixelEffectAtlas.json';
const event:VfxEvent={id:1,kind:'hero_area',visual:'annie_r',x:123,y:234,radius:80};
test('baked cues are cosmetic and skip warnings, invalid and unsupported events',()=>{
  assert.equal(eventPixelCues(event)[0].effect,'explosion');
  assert.deepEqual(eventPixelCues({...event,telegraph:true}),[]);
  assert.deepEqual(eventPixelCues({...event,radius:0}),[]);
  assert.deepEqual(eventPixelCues({...event,visual:'unmapped'}),[]);
  assert.deepEqual(eventPixelCues({...event,kind:'hero_cone',visual:'missfortune_r'}),[]);
  assert.deepEqual(eventPixelCues({...event,kind:'hero_line',visual:'swain_q',x2:300,y2:234}),[]);
});
test('in-cone artwork is placed inside effect without a new range boundary',()=>{
  const [p]=eventPixelCues({...event,kind:'hero_cone',visual:'annie_w',angle:Math.PI/2});
  assert.ok(Math.abs(p.x-event.x)<.001);assert.ok(p.y>event.y-40&&p.y<event.y-40+event.radius!);
});
test('flight exactly follows displayed position, does not modify projectile',()=>{
  const p:SnapshotProjectile={id:'one',kind:'hero_skillshot',visual:'annie_q',x:101,y:67,vx:40,vy:-20,radius:12,team:'blue',ownerColor:'#ff7a00'};
  const before={...p};const c=projectilePixelCue(p)!;
  assert.deepEqual(p,before);assert.deepEqual([c.x,c.y],[p.x,p.y]);
  assert.equal(c.angle,Math.atan2(p.vy,p.vx));
  assert.equal(projectilePixelCue({...p,visual:'lucian_r'}),undefined);
  assert.equal(projectilePixelCue({...p,visual:'pantheon_q_throw'}),undefined);
});
test('eight authored directions and exact projected residual rotation',()=>{
  assert.deepEqual(pixelDirection(NaN,8),{row:0,rotation:0});
  assert.deepEqual(pixelDirection(Infinity,8),{row:0,rotation:0});
  assert.deepEqual(pixelDirection(0,8),{row:2,rotation:0});
  assert.deepEqual(pixelDirection(Math.PI/2,8),{row:0,rotation:0});
  assert.deepEqual(pixelDirection(-Math.PI/2,8),{row:4,rotation:0});
  for(let a=-Math.PI;a<=Math.PI;a+=.013){
    const {row,rotation}=pixelDirection(a,8),az=Math.PI/2-row*Math.PI/4;
    const projected=Math.atan2(Math.sin(az)*Math.sin(40*Math.PI/180),Math.cos(az));
    assert.ok(Math.abs(Math.atan2(Math.sin(a-projected-rotation),Math.cos(a-projected-rotation)))<1e-10);
  }
});
test('zone cue cannot replay after late entry or under a telegraph',()=>{
  const z:SnapshotZone={id:'z',team:'red',visual:'akali_smoke',color:'#fff',x:10,y:20,radius:50,duration:3,remaining:3};
  assert.equal(zonePixelCue(z)?.effect,'smoke_bomb');
  assert.equal(zonePixelCue({...z,remaining:1}),undefined);
});
test('all frames and authored pivots are valid in bounded atlas',()=>{
  assert.ok(atlas.width*atlas.height*4<=16*1024*1024);
  const frames=atlas.atlas.frames as Record<string,{frame:{x:number;y:number;w:number;h:number}}>;
  const seen=new Set<string>();
  for(const m of Object.values(atlas.effects)){
    assert.ok(m.rows.length===1||m.rows.length===8);
    for(const row of m.rows)for(const f of row){
      if(!f)continue;const [name,x,y]=f as [string,number,number];assert.ok(!seen.has(name));seen.add(name);
      assert.ok(Number.isFinite(x+y));const r=frames[name].frame;
      assert.ok(r.x>=0&&r.y>=0&&r.x+r.w<=atlas.width&&r.y+r.h<=atlas.height&&r.w>0&&r.h>0);
    }
  }
  assert.equal(seen.size,Object.keys(frames).length);
});

test('Talon flash and blade ring use local body effects, never a drawn path or range outline',()=>{
  const blink={...event,kind:'hero_line' as const,visual:'talon_e',x2:323,y2:250,radius:20};
  const cues=eventPixelCues(blink);
  assert.deepEqual(cues.map(c=>[c.x,c.y]),[[123,199],[323,215],[323,215]]);
  assert.ok(replacesLegacyBurst(blink));
  const ring={...event,visual:'talon_r',radius:320};
  assert.ok(eventPixelCues(ring).every(c=>c.size<100&&c.x===ring.x&&c.y===ring.y-38));
  assert.ok(replacesLegacyBurst(ring));
  assert.equal(projectilePixelCue({id:'talon',kind:'hero_skillshot',visual:'talon_w_out',x:0,y:0,vx:1,vy:0,radius:12,team:'blue',ownerColor:'#fff'}),undefined);
});

test('Talon Q uses a larger authored slash, and blood is only consumed from explicit hit cues',()=>{
  const q={...event,kind:'hero_area' as const,visual:'talon_q',radius:30,angle:Math.PI/2};
  const slash=eventPixelCues(q);
  assert.deepEqual(slash.map(c=>c.effect),['quick_cut','heavy_hit']);
  assert.ok(slash[0].size>=90&&slash[0].alpha===1);
  assert.equal(slash[0].x,q.x);assert.equal(slash[0].y,q.y-52);
  const ready=eventPixelCues({...q,visual:'talon_q_ready'});
  assert.deepEqual(ready.map(c=>c.effect),['light_hit']);
  const blood={...q,visual:'talon_blood'};
  assert.equal(eventPixelCues(blood)[0].effect,'blood_burst');
  assert.ok(replacesLegacyBurst(blood));
  assert.deepEqual(eventPixelCues({...blood,telegraph:true}),[]);
});
