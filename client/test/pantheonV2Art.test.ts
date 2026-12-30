import {test} from 'node:test';
import assert from 'node:assert/strict';
import {isPantheonImpact,pantheonBurst,projectileTrail} from '../src/fx/fxPresets.ts';
import type {VfxEvent} from '../src/protocol.ts';
test('Pantheon particles never imply landing damage before the authority event',()=>{
 const e:VfxEvent={kind:'hero_area',visual:'pantheon_r',x:4,y:9,radius:120,color:'#fff'};
 assert.equal(isPantheonImpact(e),true);assert.ok(pantheonBurst(e).every(p=>Math.hypot(p.x-e.x,p.y-e.y)<=e.radius!));assert.deepEqual(pantheonBurst({...e,telegraph:true}),[]);
 assert.ok(projectileTrail({id:'q',visual:'pantheon_q_throw',x:40,y:0,vx:10,vy:0,radius:8}).every(p=>p.x<40));
});

import {pantheonSpearMuzzle} from '../../server/src/projectilePlane.ts';
test('short spear native sparks share the actual projected thrust rather than the ground line',()=>{
 for(const angle of [0,Math.PI/2,Math.PI,-Math.PI/2]){
  const x=300,y=580,e:VfxEvent={kind:'hero_line',visual:'pantheon_q',angle,x,y,x2:x+Math.cos(angle)*185,y2:y+Math.sin(angle)*185,radius:18,color:'#fff'};
  const start={x,y:y-40},dx=e.x2!-x,dy=e.y2!-y;
  const parts=pantheonBurst(e);assert.equal(parts.length,5);
  for(const p of parts)assert.ok(Math.abs((p.x-start.x)*dy-(p.y-start.y)*dx)<1e-7);
  const shot={id:'q',visual:'pantheon_q_throw',x,y:y-40,vx:10,vy:0,radius:8,visualHeight:40,launch:{tick:1,x,y,fromCaster:true}};
  assert.ok(projectileTrail(shot).every(p=>p.x===x),'launch-frame trail must not start behind the weapon');
 }
});
