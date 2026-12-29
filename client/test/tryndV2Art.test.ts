import {test} from 'node:test';
import assert from 'node:assert/strict';
import {isTryndImpact,tryndBurst} from '../src/fx/fxPresets.ts';
import type {VfxEvent} from '../src/protocol.ts';
test('Tryndamere V2 emits bounded sparks only from confirmed cast',()=>{
 const e:VfxEvent={kind:'hero_area',visual:'tryndamere_e',x:4,y:9,radius:35,color:'#fff'};
 assert.equal(isTryndImpact(e),true);assert.ok(tryndBurst(e).every(p=>Math.hypot(p.x-e.x,p.y-e.y)<=e.radius!));assert.deepEqual(tryndBurst({...e,telegraph:true}),[]);
});
