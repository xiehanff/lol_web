import test from 'node:test';
import assert from 'node:assert/strict';
import {heroV2Column,validHeroV2Manifest,type HeroV2Manifest} from '../src/heroV2Manifest.ts';
const m:HeroV2Manifest={id:'vayne',columns:12,revision:'1',poses:{idle:0,windup:1,attack:2,recover:3,walk1:4,walk2:5,walk3:6,walk4:7,castQ:8,castW:9,castE:10,castR:11}};
test('independent hero manifests must provide four real different walk cells and all four skills',()=>{
  assert.ok(validHeroV2Manifest(m));
  assert.equal(validHeroV2Manifest({...m,poses:{...m.poses,walk4:6}}),false);
  assert.equal(validHeroV2Manifest({...m,poses:{...m.poses,castR:12}}),false);
  assert.equal(heroV2Column(m,'dashQ'),8);
  assert.equal(heroV2Column({...m,empoweredPoses:{attack:11}},'attack',true),11);
});
