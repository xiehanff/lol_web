import test from 'node:test';
import assert from 'node:assert/strict';
import manifest from '../src/heroV2Manifests/leona.json' with {type:'json'};
import {heroV2Column,validHeroV2Manifest,type HeroV2Manifest} from '../src/heroV2Manifest.ts';
import {isLeonaImpact,leonaBurst} from '../src/fx/fxPresets.ts';
import {drawLeonaV2Burst,drawLeonaV2Projectile} from '../src/leonaV2Effects.ts';
import type {SnapshotProjectile,VfxEvent} from '../src/protocol.ts';
test('Leona four real gait frames and shield-bash selection',()=>{
 const m=manifest as HeroV2Manifest;
 assert.ok(validHeroV2Manifest(m));
 assert.deepEqual((['walk1','walk2','walk3','walk4'] as const).map(k=>heroV2Column(m,k)),[4,5,6,7]);
 assert.equal(heroV2Column(m,'attack',true),8);assert.equal(heroV2Column(m,'attack'),2);
 assert.equal(heroV2Column(m,'castR',true),11);
});
test('Leona impact particles stay inside blast radius; obsolete E line is ignored',()=>{
 const area:VfxEvent={kind:'hero_area',visual:'leona_r',x:100,y:100,radius:140,color:'#fff'};
 assert.ok(isLeonaImpact(area));assert.equal(leonaBurst(area).length,8);
 assert.ok(leonaBurst(area).every(e=>Math.hypot(e.x-area.x,e.y-area.y)<=area.radius!));
 assert.deepEqual(leonaBurst({...area,telegraph:true}),[]);
 const line:VfxEvent={kind:'hero_line',visual:'leona_e',x:0,y:0,x2:80,y2:40,radius:18,color:'#fff'};
 assert.equal(isLeonaImpact(line),false);assert.deepEqual(leonaBurst(line),[]);
 assert.equal(drawLeonaV2Burst({} as CanvasRenderingContext2D,line as Parameters<typeof drawLeonaV2Burst>[1],0),false);
});

test('Leona E sword light scales with radius and starts on center axis without a backward rectangular trail',()=>{
 const fills:string[]=[];const starts:number[]=[];let strokes=0,rects=0;
 const ctx={save(){},restore(){},beginPath(){},moveTo(x:number){starts.push(x);},quadraticCurveTo(){},closePath(){},
   fill(){fills.push(this.fillStyle);},stroke(){strokes++;},fillRect(){rects++;},fillStyle:'',globalAlpha:1} as unknown as CanvasRenderingContext2D;
 const p={id:'shot_1',visual:'leona_e',radius:20.7,x:360,y:260,visualHeight:40,vx:1450,vy:0,launch:{x:300,y:300,facing:0}} as SnapshotProjectile;
 assert.ok(drawLeonaV2Projectile(ctx,p));assert.equal(starts.length,3);assert.ok(starts.every(v=>v===0));
 assert.deepEqual(fills,['#e6a23e','#ffc760','#fff1b2']);assert.equal(strokes,0);assert.equal(rects,0);
});
