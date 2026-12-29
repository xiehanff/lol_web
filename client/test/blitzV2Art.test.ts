import test from 'node:test';
import assert from 'node:assert/strict';
import {blitzBurst,isBlitzImpact} from '../src/fx/fxPresets.ts';
import type {VfxEvent} from '../src/protocol.ts';
test('Blitz native discharge spark budget and positions stay within received impact hull',()=>{
  const e:VfxEvent={kind:'hero_area',visual:'blitzcrank_r',x:100,y:200,radius:175};
  assert.ok(isBlitzImpact(e));const b=blitzBurst(e);assert.equal(b.length,8);
  assert.ok(b.every(p=>Math.hypot(p.x-e.x,p.y-e.y)<=175&&p.preset==='hexSpark'));
  assert.equal(b.reduce((n,p)=>n+p.count,0),16);
  assert.deepEqual(blitzBurst({...e,telegraph:true}),[]);
  assert.deepEqual(blitzBurst({...e,visual:'lux_r'}),[]);
});
