import test from 'node:test';
import assert from 'node:assert/strict';
import {braumBurst,projectileTrail} from '../src/fx/fxPresets.ts';
import {heroV2Column,validHeroV2Manifest,type HeroV2Manifest} from '../src/heroV2Manifest.ts';
import manifest from '../src/heroV2Manifests/braum.json' with {type:'json'};
import type {VfxEvent} from '../src/protocol.ts';
test('Braum E walking uses four independent guard art columns; ordinary walking remains distinct',()=>{
 const m=manifest as HeroV2Manifest;
 assert.ok(validHeroV2Manifest(m));
 const moves=['walk1','walk2','walk3','walk4'] as const;
 assert.deepEqual(moves.map(x=>heroV2Column(m,x,true)),[12,13,14,15]);
 assert.deepEqual(moves.map(x=>heroV2Column(m,x,false)),[4,5,6,7]);
});
test('Braum P/W/E confirmed particles bounded and Q trail sourced behind live projectile',()=>{
  const e:VfxEvent={kind:'hero_area',visual:'braum_e',x:100,y:200,radius:40};
  const burst=braumBurst(e);assert.equal(burst.length,4);
  assert.ok(burst.every(p=>Math.hypot(p.x-e.x,p.y-e.y)<40));assert.deepEqual(braumBurst({...e,telegraph:true}),[]);
  assert.ok(projectileTrail({id:'b',x:100,y:200,vx:10,vy:0,radius:16,visual:'braum_q'}).every(p=>p.x<100));
});
