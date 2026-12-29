import {test} from 'node:test';
import assert from 'node:assert/strict';
import {healthBarLayout,HEALTH_SHIELD_COLOR,MAGIC_SHIELD_COLOR} from '../src/healthBar.ts';

test('mixed shield counts only the nonmagic share as ordinary, with contiguous segments',()=>{
  assert.deepEqual(healthBarLayout(500,1000,200,80),{
    capacity:1000,ordinary:120,magic:80,healthEnd:.5,ordinaryEnd:.62,magicEnd:.7,
  });
  assert.notEqual(MAGIC_SHIELD_COLOR,HEALTH_SHIELD_COLOR);
});

test('magic-only and ordinary-only shields occupy their own segments, including at full hp',()=>{
  const magic=healthBarLayout(1000,1000,250,250);
  assert.equal(magic.capacity,1250);
  assert.equal(magic.healthEnd,.8);
  assert.equal(magic.ordinaryEnd,.8);
  assert.equal(magic.magicEnd,1);
  const ordinary=healthBarLayout(1000,1000,250);
  assert.equal(ordinary.healthEnd,.8);
  assert.equal(ordinary.ordinaryEnd,1);
  assert.equal(ordinary.magicEnd,1);
});

test('mixed overflow expands the capacity without exceeding the bar on rounding',()=>{
  const {healthEnd,ordinaryEnd,magicEnd}=healthBarLayout(980,1000,333,117);
  const [hp,normal,magic]=[healthEnd,ordinaryEnd,magicEnd].map(r=>Math.round(r*86));
  assert.ok(hp<normal&&normal<magic);
  assert.equal(magic,86);
  assert.equal(hp+(normal-hp)+(magic-normal),86);
});

test('missing or stale magic share is safe and zero bars stay finite',()=>{
  assert.equal(healthBarLayout(250,500,40,41).magic,40);
  assert.equal(healthBarLayout(250,500,40,-1).magic,0);
  assert.equal(healthBarLayout(250,500,40).ordinary,40);
  assert.deepEqual(healthBarLayout(0,0,0),{
    capacity:1,ordinary:0,magic:0,healthEnd:0,ordinaryEnd:0,magicEnd:0,
  });
});
