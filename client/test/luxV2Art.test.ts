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

import {luxRVisualLine} from '../src/luxRVisualLine.ts';
import {freeProjectileRay,luxRMuzzle,PROJECTILE_HEIGHT} from '../../server/src/projectilePlane.ts';
import {drawLuxV2Burst} from '../src/luxV2Effects.ts';
import {solarBurst} from '../src/fx/fxPresets.ts';
import type {ActiveVfx} from '../src/renderer.ts';
test('Lux R uses the center line and forward art lead in each authored direction, including warning and particles',()=>{
  const tips=[[Math.PI/2,160,152],[0,247,145],[-Math.PI/2,160,40],[Math.PI,73,144]];
  for(const [angle,px,py] of tips){
    const p={x:500,y:600},m=luxRMuzzle(angle),ray=freeProjectileRay(p,'lux_r',angle,180,1300)!;
    assert.ok(Math.abs(m.x-(px/320-.5)*92)<.001&&Math.abs(m.y-((py/320-.91)*92+4))<.001);
    const e:VfxEvent={id:1,kind:'hero_line',visual:'lux_r',x:ray.x,y:ray.y,x2:ray.x+ray.dx*ray.length,y2:ray.y+ray.dy*ray.length,radius:36.45};
    const line=luxRVisualLine(e)!;
    const dx0=Math.cos(angle),dy0=Math.sin(angle),lead=Math.max(0,m.x*dx0+(m.y+PROJECTILE_HEIGHT)*dy0);
    assert.ok(Math.hypot(line.start.x-e.x-dx0*lead,line.start.y-e.y+PROJECTILE_HEIGHT-dy0*lead)<1e-6);
    assert.deepEqual(line.end,{x:e.x2,y:e.y2!-PROJECTILE_HEIGHT});
    const cursor={x:p.x+Math.cos(angle)*180,y:p.y+Math.sin(angle)*180-PROJECTILE_HEIGHT};
    assert.ok(Math.abs((cursor.x-line.start.x)*line.dy-(cursor.y-line.start.y)*line.dx)/line.length<1e-6);
    assert.ok(solarBurst(e).every(p=>Math.abs((p.x-line.start.x)*line.dy-(p.y-line.start.y)*line.dx)/line.length<e.radius!));
    for(const telegraph of [true,false]){
      const translations:number[][]=[],rotations:number[][]=[];
      const ctx=new Proxy({globalAlpha:1} as CanvasRenderingContext2D,{get(target,key){
        if(key==='globalAlpha')return target.globalAlpha;
        if(key==='translate')return(...a:number[])=>translations.push(a);
        if(key==='rotate')return(...a:number[])=>rotations.push(a);
        if(key==='createLinearGradient')return()=>({addColorStop(){}});
        return()=>{};
      }});
      assert.ok(drawLuxV2Burst(ctx,{...e,telegraph,color:'#fff',life:.2,maxLife:.3} as ActiveVfx,.2));
      assert.deepEqual(translations,[[line.start.x,line.start.y]]);
      assert.deepEqual(rotations,[[line.angle]]);
    }
  }
  assert.equal(luxRVisualLine({x:0,y:0,x2:0,y2:0}),undefined);
});
