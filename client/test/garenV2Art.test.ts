import assert from 'node:assert/strict';
import test from 'node:test';
import {isGarenImpact,garenBurst} from '../src/fx/fxPresets.ts';
import type {VfxEvent} from '../src/protocol.ts';
test('Garen V2 native burst is bounded and driven only by confirmed skill area',()=>{
 const e:VfxEvent={kind:'hero_area',visual:'garen_e',x:5,y:7,radius:105,color:'#eee'};
 assert.equal(isGarenImpact(e),true);assert.ok(garenBurst(e).every(p=>Math.hypot(p.x-e.x,p.y-e.y)<=105));
 assert.deepEqual(garenBurst({...e,telegraph:true}),[]);
});
