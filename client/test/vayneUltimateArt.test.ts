import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {vayneUltimatePose,isVayneUltimateBolt} from '../src/vayneUltimateForm.ts';
import type {HeroPose} from '../src/heroArt.ts';
import {muzzleAnchor,projectileVisualPoint} from '../src/projectileMuzzle.ts';
import type {SnapshotProjectile} from '../src/protocol.ts';
import {heroV2Column,validHeroV2Manifest} from '../src/heroV2Manifest.ts';
const manifest=JSON.parse(readFileSync(new URL('../src/heroV2Manifests/vayne.json',import.meta.url),'utf8'));

test('R timer selects independently authored complete form; expiry restores exact ordinary pose',()=>{
  assert.ok(validHeroV2Manifest(manifest));
  const poses:HeroPose[]=['idle','windup','attack','recover','walk1','walk2','walk3','walk4','castQ','castW','castE','castR','roll1','dashQ','roll2'];
  const columns=poses.map(p=>heroV2Column(manifest,vayneUltimatePose(p,true)));
  assert.deepEqual(columns,Array.from({length:15},(_,i)=>16+i));
  for(const p of poses)assert.equal(vayneUltimatePose(p,false),p);
  assert.equal(vayneUltimatePose('death',true),'death');
  assert.equal(vayneUltimatePose('stagger',true),'vayneRRecover');
});

test('four direction R muzzle uses the observed loaded bolt tip, not ordinary small crossbow',()=>{
  // Independent 320-grid measurements on complete new atlas.
  const world=(p:number[][])=>p.map(([x,y])=>[(x/320-.5)*92,(y/320-.91)*92+4]);
  const aa=world([[167,222],[279,159],[162,62],[40,159]]);
  const e=world([[160,243],[279,181],[151,57],[37,180]]);
  for(const [i,angle] of [Math.PI/2,0,-Math.PI/2,Math.PI].entries()){
    for(const [visual,points] of [['vayne_r_aa',aa],['vayne_r_e',e]] as const){
      const anchor=muzzleAnchor('vayne',Math.cos(angle),Math.sin(angle),'p_1',false,visual);
      assert.ok(Math.hypot(anchor.x-points[i][0],anchor.y-points[i][1])<.6);
      const ordinary=muzzleAnchor('vayne',Math.cos(angle),Math.sin(angle),'p_1',false,visual==='vayne_r_e'?'vayne_e':'vayne_aa');
      assert.ok(Math.hypot(anchor.x-ordinary.x,anchor.y-ordinary.y)>2);
      const shot={id:'p_1',kind:visual==='vayne_r_e'?'vayne_e':'vayne_aa',visual,launch:{tick:1,x:1000,y:1000,championId:'vayne',fromCaster:true,facing:angle,distance:350,targetKind:'player'},x:1000,y:1000,vx:Math.cos(angle)*300,vy:Math.sin(angle)*300,radius:5} as SnapshotProjectile;
      const projected=projectileVisualPoint(shot,'vayne');
      assert.equal(projected.x,1000);assert.equal(projected.y,960);
      assert.ok(isVayneUltimateBolt(shot.visual));
    }
  }
  assert.equal(isVayneUltimateBolt('vayne_aa'),false);
});
