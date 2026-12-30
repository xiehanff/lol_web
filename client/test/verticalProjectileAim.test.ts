import {freeProjectileRay} from '../../server/src/projectilePlane.ts';
import test from 'node:test';
import assert from 'node:assert/strict';
import type {ChampionId,SnapshotProjectile} from '../src/protocol.ts';
import {muzzleAnchor,projectileVisualPoint} from '../src/projectileMuzzle.ts';

// Every ordinary caster-origin free-aim projectile family. Homing/targeted,
// ground landing, wave/fan and locked rapid fire have separate geometry.
const families:ReadonlyArray<readonly [ChampionId,string]>=[
 ['ahri','ahri_q_out'],['ahri','ahri_e'],['akali','akali_e'],['ashe','ashe_r'],
 ['blitzcrank','blitz_hook'],['braum','braum_q'],['jinx','jinx_w'],['jinx','jinx_r'],
 ['leesin','leesin_q'],['leona','leona_e'],['lucian','lucian_w'],['lux','lux_q'],
 ['lux','lux_w'],['morgana','morgana_q'],['pantheon','pantheon_q_throw'],
 ['swain','swain_e_out'],['veigar','veigar_q'],['lux','summoner_snowball']
];
test('all free-aim families: body center, cursor, complete ray and terminal are collinear',()=>{
 for(const [hero,visual] of families)for(let degrees=-180;degrees<180;degrees+=2)for(const aim of [0,12,30,50,70,140,240,480,700]){
   const angle=degrees*Math.PI/180,dx=Math.cos(angle),dy=Math.sin(angle),origin={x:1000,y:580};
   const a=muzzleAnchor(hero,dx,dy,'shot_1',false,visual),ray=freeProjectileRay(origin,visual,angle,aim,480)!;
   const sample=(d:number):SnapshotProjectile=>({id:'shot_1',kind:'hero_skillshot',visual,ownerId:'p',team:'blue',ownerColor:'#fff',
    x:ray.x+ray.dx*d,y:ray.y+ray.dy*d,vx:ray.dx*1000,vy:ray.dy*1000,radius:12,visualHeight:ray.height});
   const first=projectileVisualPoint(sample(0),undefined);
   assert.deepEqual([ray.x,ray.y],[origin.x,origin.y]);
   assert.deepEqual([first.x,first.y],[origin.x,origin.y-ray.height]);
   const target={x:origin.x+dx*aim,y:origin.y+dy*aim};
   if((target.x-ray.x)*dx+(target.y-ray.y)*dy>1){
    assert.ok(Math.abs((target.x-ray.x)*ray.dy-(target.y-ray.y)*ray.dx)<1e-7);
   }
   assert.ok(ray.dx*dx+ray.dy*dy>0);
   for(let i=0;i<=20;i++){
    const raw=sample(ray.length*i/20),q=projectileVisualPoint(raw,undefined);
    assert.ok(Math.abs((q.x-first.x)*ray.dy-(q.y-first.y)*ray.dx)<1e-7);
    assert.equal(q.vx,raw.vx);assert.equal(q.vy,raw.vy);
   }
   const far=sample(ray.length);
   assert.ok(Math.abs(Math.hypot(far.x-origin.x,far.y-origin.y)-480)<1e-7);
 }
});
test('Ashe fan arrows share the bow source and retain individual fixed velocities',()=>{
 const origin={x:1000,y:580},facing=-Math.PI/2;
 const center=freeProjectileRay(origin,'ashe_w',facing,70,480)!;
 for(const offset of [-.4,-.2,0,.2,.4]){
  const ray=freeProjectileRay(origin,'ashe_w',facing,70,480,undefined,offset)!;
  assert.equal(ray.x,center.x);assert.equal(ray.y,center.y);
  assert.ok(Math.abs(ray.angle-center.angle-offset)<1e-7);
 }
});
