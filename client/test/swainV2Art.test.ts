import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {heroV2Column,validHeroV2Manifest,type HeroV2Manifest} from '../src/heroV2Manifest.ts';
const manifest=JSON.parse(readFileSync(new URL('../src/heroV2Manifests/swain.json',import.meta.url),'utf8')) as HeroV2Manifest;
test('Swain V2 provides four separate demon walk cells and valid cast cells',()=>{
 assert.ok(validHeroV2Manifest(manifest));
 assert.deepEqual(['demonWalk1','demonWalk2','demonWalk3','demonWalk4'].map(p=>heroV2Column(manifest,p as Parameters<typeof heroV2Column>[1])),[16,17,18,19]);
 assert.equal(heroV2Column(manifest,'demonCastQ'),13);
 assert.equal(heroV2Column(manifest,'demonCastR'),15);
});
