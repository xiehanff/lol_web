import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {heroV2Column,validHeroV2Manifest,type HeroV2Manifest} from '../src/heroV2Manifest.ts';
import {swainUltimatePose,swainDemonSpriteScale} from '../src/swainUltimateForm.ts';
import {projectileVisualPoint,muzzleAnchor} from '../src/projectileMuzzle.ts';
import {freeProjectileRay,swainDemonMuzzle} from '../../server/src/projectilePlane.ts';
const manifest=JSON.parse(readFileSync(new URL('../src/heroV2Manifests/swain.json',import.meta.url),'utf8')) as HeroV2Manifest;
test('Swain independent demon atlas: four hover, separate AA and all four cast poses',()=>{
 assert.ok(validHeroV2Manifest(manifest));
 assert.equal(manifest.cellSize,80);assert.equal(manifest.columns,24);
 assert.deepEqual(['demonWalk1','demonWalk2','demonWalk3','demonWalk4'].map(p=>heroV2Column(manifest,p as Parameters<typeof heroV2Column>[1])),[16,17,18,19]);
 assert.deepEqual(['demonCastQ','demonCastW','demonCastE','demonCastR'].map(p=>heroV2Column(manifest,p as Parameters<typeof heroV2Column>[1])),[20,21,22,23]);
 assert.deepEqual(['demonWindup','demonAttack','demonRecover'].map(p=>heroV2Column(manifest,p as Parameters<typeof heroV2Column>[1])),[13,14,15]);
});
test('authoritative R switches all living poses and restores ordinary/death with no stale form',()=>{
 for(const pose of ['idle','breathe','walk1','walk2','walk3','walk4','windup','attack','recover','castQ','castW','castE','castR','stagger'] as const){
  assert.match(swainUltimatePose(pose,true),/^demon/);assert.equal(swainUltimatePose(pose,false),pose);
 }
 assert.equal(swainUltimatePose('death',true),'death');
 assert.equal(new Set([0,1,2,3].map(i=>swainUltimatePose('idle',true,i))).size,4);
 assert.equal(swainDemonSpriteScale('idle'),1);assert.equal(swainDemonSpriteScale('demonCastE'),1.2);
});
test('demon E retains center authority and remains straight; AA identity survives R expiry',()=>{
 for(const angle of [0,Math.PI/2,Math.PI,-Math.PI/2]){
  const a=swainDemonMuzzle('E',angle),origin={x:1000,y:580};
  const ray=freeProjectileRay(origin,'swain_r_e_out',angle,180,400)!;
  assert.deepEqual([ray.x,ray.y],[origin.x,origin.y]);
  const raw={id:'shot_1',kind:'hero_skillshot' as const,visual:'swain_r_e_out',team:'blue' as const,ownerColor:'#fff',radius:12,x:ray.x,y:ray.y,vx:ray.dx*900,vy:ray.dy*900,visualHeight:ray.height,launch:{tick:1,x:origin.x,y:origin.y,fromCaster:true,championId:'swain' as const,facing:angle,distance:ray.length,aimDistance:180}};
  const first=projectileVisualPoint(raw,'swain'),end=projectileVisualPoint({...raw,x:ray.x+ray.dx*ray.length,y:ray.y+ray.dy*ray.length},undefined);
  assert.ok(Math.abs((end.x-first.x)*ray.dy-(end.y-first.y)*ray.dx)<1e-7);
  const lead=Math.max(0,Math.min(180,a.x*ray.dx+(a.y+ray.height)*ray.dy));
  if(lead>2){
   assert.equal(first.visualHidden,true);
   const atLead=projectileVisualPoint({...raw,x:origin.x+ray.dx*lead,y:origin.y+ray.dy*lead},'swain');
   assert.notEqual(atLead.visualHidden,true);
  }
  assert.deepEqual(muzzleAnchor('swain',Math.cos(angle),Math.sin(angle),'proj_1',false,'swain_r_aa'),swainDemonMuzzle('AA',angle));
 }
});
