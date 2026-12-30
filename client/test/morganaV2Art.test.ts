import test from 'node:test';
import assert from 'node:assert/strict';
import manifest from '../src/heroV2Manifests/morgana.json' with {type:'json'};
import {heroV2Column,validHeroV2Manifest,type HeroV2Manifest} from '../src/heroV2Manifest.ts';
import {isMorganaImpact,morganaBurst} from '../src/fx/fxPresets.ts';
import type {VfxEvent} from '../src/protocol.ts';
test('Morgana folded and R spread wings have separate four-frame gait and retain distinct spell poses',()=>{
 const m=manifest as HeroV2Manifest;
 assert.ok(validHeroV2Manifest(m));const poses=['walk1','walk2','walk3','walk4'] as const;
 assert.deepEqual(poses.map(p=>heroV2Column(m,p)),[4,5,6,7]);assert.deepEqual(poses.map(p=>heroV2Column(m,p,true)),[20,21,22,23]);
 assert.equal(heroV2Column(m,'castE',true),18);assert.equal(heroV2Column(m,'castQ',true),16);
});
test('Morgana particles only emit from bounded actual contact or chain events',()=>{
 const e:VfxEvent={kind:'hero_area',visual:'morgana_q',x:50,y:100,radius:22,color:'#fff'};
 assert.ok(isMorganaImpact(e));assert.ok(morganaBurst(e).every(p=>Math.hypot(p.x-e.x,p.y-e.y)<=e.radius!));
 assert.deepEqual(morganaBurst({...e,telegraph:true}),[]);
 const link:VfxEvent={kind:'hero_line',visual:'morgana_r',x:0,y:0,x2:120,y2:30,radius:22,color:'#fff'};
 assert.equal(morganaBurst(link).length,6);
 assert.ok(morganaBurst(link).every(p=>p.x>=0&&p.x<=120&&p.y===p.x/4));
});
