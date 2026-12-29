import test from 'node:test';
import assert from 'node:assert/strict';
import {malphiteBurst,isMalphiteImpact,impactBurst} from '../src/fx/fxPresets.ts';
import type {VfxEvent} from '../src/protocol.ts';
const e:VfxEvent={kind:'malphite_r_impact',x:200,y:100,radius:130};
test('Malphite native impact burst uses bounded authority geometry and finite particle budget',()=>{
  assert.ok(isMalphiteImpact(e));const b=impactBurst(e);assert.equal(b.length,8);
  assert.ok(b.every(p=>Math.hypot(p.x-e.x,p.y-e.y)<=e.radius!&&p.preset==='stoneChip'));
  assert.ok(b.reduce((n,p)=>n+p.count,0)<=24);
  assert.deepEqual(malphiteBurst({...e,telegraph:true}),[]);
  assert.deepEqual(malphiteBurst({...e,radius:0}),[]);
});
test('Malphite empowered cone starts only inside confirmed angular sector',()=>{
  const w={...e,kind:'malphite_w_cone' as const,angle:Math.PI/2,halfAngle:Math.PI/4};
  assert.ok(malphiteBurst(w).every(p=>Math.abs(Math.atan2(p.y-w.y,p.x-w.x)-w.angle)<=w.halfAngle));
});
