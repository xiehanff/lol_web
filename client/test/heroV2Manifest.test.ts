import test from 'node:test';
import assert from 'node:assert/strict';
import {heroV2Column,heroV2SpriteSize,heroV2NativeCell,validHeroV2Manifest,type HeroV2Manifest} from '../src/heroV2Manifest.ts';
const m:HeroV2Manifest={id:'vayne',columns:12,revision:'1',poses:{idle:0,windup:1,attack:2,recover:3,walk1:4,walk2:5,walk3:6,walk4:7,castQ:8,castW:9,castE:10,castR:11}};
test('independent hero manifests must provide four real different walk cells and all four skills',()=>{
  assert.ok(validHeroV2Manifest(m));
  assert.equal(validHeroV2Manifest({...m,poses:{...m.poses,walk4:6}}),false);
  assert.equal(validHeroV2Manifest({...m,poses:{...m.poses,castR:12}}),false);
  assert.equal(heroV2Column(m,'dashQ'),8);
  assert.equal(heroV2Column({...m,empoweredPoses:{attack:11}},'attack',true),11);
});

test('manifest art scale preserves other heroes and supports uniform spear hero visual adjustments',()=>{
  const large={...m,cellSize:96 as const};
  assert.equal(heroV2SpriteSize(m,2.55),92);
  assert.equal(heroV2SpriteSize(large,2.55),138);
  assert.equal(heroV2SpriteSize({...large,displayScale:1.2},2.55),165);
  assert.equal(heroV2SpriteSize({...large,displayScale:1.13},2.55),156);
  for(const n of [0,NaN,Infinity,1.6])assert.equal(validHeroV2Manifest({...m,displayScale:n}),false);
  assert.equal(validHeroV2Manifest({...m,displayScale:1.2}),true);
});

test('native atlas density doubles source detail without changing world sprite size',()=>{
  assert.equal(heroV2NativeCell(m),128);
  assert.equal(heroV2NativeCell({...m,cellSize:96}),192);
  assert.equal(heroV2SpriteSize(m,2.55),92);
  assert.equal(heroV2SpriteSize({...m,cellSize:96,displayScale:1.2},2.55),165);
});
