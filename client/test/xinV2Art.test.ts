import assert from 'node:assert/strict';
import test from 'node:test';
import {isXinImpact,xinBurst} from '../src/fx/fxPresets.ts';
import type {VfxEvent} from '../src/protocol.ts';
import {validHeroV2Manifest,heroV2Column} from '../src/heroV2Manifest.ts';
import manifest from '../src/heroV2Manifests/xinzhao.json' with {type:'json'};

test('Xin V2 particles never prefire the delayed thrust and remain within authority line',()=>{
  const e:VfxEvent={kind:'hero_line',visual:'xinzhao_w',x:10,y:20,x2:340,y2:20,radius:15,color:'#eee',telegraph:true};
  assert.equal(isXinImpact(e),false);assert.deepEqual(xinBurst(e),[]);
  const burst=xinBurst({...e,telegraph:false});assert.equal(burst.length,5);
  assert.ok(burst.every(p=>p.x>=10&&p.x<=340&&p.y===20));
});
test('Xin distinct V2 walk frames and second thrust map to separate drawings',()=>{
  assert.ok(validHeroV2Manifest(manifest as never));
  assert.notEqual(heroV2Column(manifest as never,'castW'),heroV2Column(manifest as never,'castWThrust'));
});
