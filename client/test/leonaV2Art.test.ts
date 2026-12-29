import test from 'node:test';
import assert from 'node:assert/strict';
import manifest from '../src/heroV2Manifests/leona.json' with {type:'json'};
import {heroV2Column,validHeroV2Manifest,type HeroV2Manifest} from '../src/heroV2Manifest.ts';
import {isLeonaImpact,leonaBurst} from '../src/fx/fxPresets.ts';
import type {VfxEvent} from '../src/protocol.ts';
test('Leona four real gait frames and shield-bash selection',()=>{
 const m=manifest as HeroV2Manifest;
 assert.ok(validHeroV2Manifest(m));
 assert.deepEqual((['walk1','walk2','walk3','walk4'] as const).map(k=>heroV2Column(m,k)),[4,5,6,7]);
 assert.equal(heroV2Column(m,'attack',true),8);assert.equal(heroV2Column(m,'attack'),2);
 assert.equal(heroV2Column(m,'castR',true),11);
});
test('Leona particles originate on authoritative E segment or inside confirmed blast radius',()=>{
 const area:VfxEvent={kind:'hero_area',visual:'leona_r',x:100,y:100,radius:140,color:'#fff'};
 assert.ok(isLeonaImpact(area));assert.equal(leonaBurst(area).length,8);
 assert.ok(leonaBurst(area).every(e=>Math.hypot(e.x-area.x,e.y-area.y)<=area.radius!));
 assert.deepEqual(leonaBurst({...area,telegraph:true}),[]);
 const line:VfxEvent={kind:'hero_line',visual:'leona_e',x:0,y:0,x2:80,y2:40,radius:18,color:'#fff'};
 assert.ok(leonaBurst(line).every(e=>e.x>=0&&e.x<=80&&e.y===e.x/2));
});
