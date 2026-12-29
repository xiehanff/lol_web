import test from 'node:test';
import assert from 'node:assert/strict';
import {directionOf,heroArtVersion,viFrameColumn,ART_DIRECTIONS} from '../src/heroArtVersion.ts';
test('Vi is the only V2 hero and directions are independent of mirror',()=>{
  assert.equal(heroArtVersion('vi'),'v2');assert.equal(heroArtVersion('vayne'),'v1');
  assert.deepEqual(ART_DIRECTIONS,['down','right','up','left']);
  assert.deepEqual([0,Math.PI/2,Math.PI,-Math.PI/2].map(directionOf),['right','down','left','up']);
  assert.equal(directionOf(Math.PI*2),'right');assert.equal(directionOf(NaN),'down');
});
test('Vi uses separate atlas key drawings for the actual attack, charge and casts',()=>{
  assert.deepEqual(['idle','walk1','walk3','attack','charge','dashQ','castE','dashR'].map(p=>viFrameColumn(p as Parameters<typeof viFrameColumn>[0])),[0,8,10,3,4,5,6,7]);
  assert.equal(viFrameColumn('windup'),4);assert.equal(viFrameColumn('castR'),7);
});

test('Vi walk uses four separately painted, ordered gait phases',()=>{
  assert.deepEqual(['walk1','walk2','walk3','walk4'].map(p=>viFrameColumn(p as Parameters<typeof viFrameColumn>[0])),[8,9,10,11]);
});
