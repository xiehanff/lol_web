import {test} from 'node:test';
import assert from 'node:assert/strict';
import {instantArtCast,setInstantArtCast} from '../src/instantArtCast.js';
import type {PlayerEntity} from '../src/types.js';
test('instant casting only changes a finite visual-only snapshot field',()=>{
  const p={alive:true,x:10,y:20,facing:1.3,anim:'walk',aaWindup:.12,moveTarget:{x:20,y:50},heroState:{}} as PlayerEntity;
  const state={anim:p.anim,aaWindup:p.aaWindup,moveTarget:p.moveTarget,facing:p.facing};
  setInstantArtCast({time:2},p,'W');
  assert.deepEqual(instantArtCast(p,2.1),{skill:'W',facing:1.3});
  assert.deepEqual({anim:p.anim,aaWindup:p.aaWindup,moveTarget:p.moveTarget,facing:p.facing},state);
  assert.equal(instantArtCast(p,2.26),undefined);
  setInstantArtCast({time:3},p,'E',{x:10,y:0});
  assert.deepEqual(instantArtCast(p,3.1),{skill:'E',facing:-Math.PI/2});
  p.alive=false;
  assert.equal(instantArtCast(p,3.2),undefined);
});
