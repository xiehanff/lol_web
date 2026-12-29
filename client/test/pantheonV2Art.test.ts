import {test} from 'node:test';
import assert from 'node:assert/strict';
import {isPantheonImpact,pantheonBurst,projectileTrail} from '../src/fx/fxPresets.ts';
import type {VfxEvent} from '../src/protocol.ts';
test('Pantheon particles never imply landing damage before the authority event',()=>{
 const e:VfxEvent={kind:'hero_area',visual:'pantheon_r',x:4,y:9,radius:120,color:'#fff'};
 assert.equal(isPantheonImpact(e),true);assert.ok(pantheonBurst(e).every(p=>Math.hypot(p.x-e.x,p.y-e.y)<=e.radius!));assert.deepEqual(pantheonBurst({...e,telegraph:true}),[]);
 assert.ok(projectileTrail({id:'q',visual:'pantheon_q_throw',x:40,y:0,vx:10,vy:0,radius:8}).every(p=>p.x<40));
});
