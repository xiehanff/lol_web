import test from 'node:test';
import assert from 'node:assert/strict';
import manifest from '../src/heroV2Manifests/jinx.json' with {type:'json'};
import {heroV2Column,validHeroV2Manifest,type HeroV2Manifest} from '../src/heroV2Manifest.ts';
import {isJinxImpact,jinxBurst,projectileTrail} from '../src/fx/fxPresets.ts';
import type {VfxEvent} from '../src/protocol.ts';
test('Jinx has unique real gait rows in both weapon modes and correct skill pose mapping',()=>{
 const m=manifest as HeroV2Manifest;
 assert.ok(validHeroV2Manifest(m));
 const walk=['walk1','walk2','walk3','walk4'] as const;
 assert.deepEqual(walk.map(k=>heroV2Column(m,k)),[4,5,6,7]);
 assert.deepEqual(walk.map(k=>heroV2Column(m,k,true)),[12,13,14,15]);
 assert.equal(heroV2Column(m,'castW',true),9);assert.equal(heroV2Column(m,'attack',true),11);
});
test('Jinx particles are bounded and strictly authority gated',()=>{
 const e:VfxEvent={kind:'hero_area',visual:'jinx_r',x:100,y:200,radius:115,color:'#fff'};
 assert.ok(isJinxImpact(e));
 const burst=jinxBurst(e);assert.equal(burst.reduce((a,b)=>a+b.count,0),24);
 assert.ok(burst.every(p=>Math.hypot(p.x-e.x,p.y-e.y)<=e.radius!));
 assert.deepEqual(jinxBurst({...e,telegraph:true}),[]);
 assert.deepEqual(jinxBurst({...e,visual:'lux_r'}),[]);
 assert.equal(projectileTrail({id:'a',x:0,y:0,vx:950,vy:0,radius:18,visual:'jinx_r'})[0].preset,'jinxEmber');
});
