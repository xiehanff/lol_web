import test from 'node:test';
import assert from 'node:assert/strict';
import {maokaiBurst,projectileTrail} from '../src/fx/fxPresets.ts';
import type {VfxEvent} from '../src/protocol.ts';
test('Maokai effects consume only bounded real impact snapshots and trail behind live branch',()=>{
  const e:VfxEvent={kind:'hero_area',visual:'maokai_e',x:100,y:200,radius:125};
  assert.ok(maokaiBurst(e).every(p=>Math.hypot(p.x-e.x,p.y-e.y)<125&&p.preset==='leafChip'));
  assert.equal(maokaiBurst(e).reduce((n,p)=>n+p.count,0),16);
  assert.deepEqual(maokaiBurst({...e,telegraph:true}),[]);
  const trail=projectileTrail({id:'p',x:100,y:200,vx:12,vy:0,radius:12,visual:'maokai_r'});
  assert.equal(trail[0]?.preset,'leafChip');assert.ok(trail.every(p=>p.x<100));
});
