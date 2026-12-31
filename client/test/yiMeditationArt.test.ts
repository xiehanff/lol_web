import assert from 'node:assert/strict';
import test from 'node:test';
import {readFileSync} from 'node:fs';
import type {SnapshotPlayer} from '../src/protocol';
import {yiMeditationLift} from '../src/yiMeditationArt';
import {yiUltimatePose} from '../src/yiUltimateForm';
import {heroV2Column,validHeroV2Manifest,type HeroV2Manifest} from '../src/heroV2Manifest';
import {championNameplateHeight} from '../src/actorNameplates';
const manifest=JSON.parse(readFileSync(new URL('../src/heroV2Manifests/masteryi.json',import.meta.url),'utf8')) as HeroV2Manifest;
const player=(active:boolean,alive=true)=>({championId:'masteryi',alive,skills:{W:{active},R:{active:false}}}) as SnapshotPlayer;
test('Meditation uses authoritative W only; breathing lift and nameplate clear full raised sword',()=>{
  for(let t=0;t<8;t+=.05){const lift=yiMeditationLift(player(true),t);assert.ok(lift>=12&&lift<=16);assert.equal(yiMeditationLift(player(false),t),0);assert.equal(yiMeditationLift(player(true,false),t),0);}
  assert.equal(yiMeditationLift({...player(true),dashKind:'hero_dash'},0),0);
  assert.ok(championNameplateHeight(player(true))>championNameplateHeight(player(false)));
});
test('R independently selects all living poses; W and death always retain their own pose',()=>{
  assert.ok(validHeroV2Manifest(manifest));assert.equal(manifest.columns,24);
  for(const [pose,col] of [['idle',12],['windup',13],['attack',14],['recover',15],['walk1',16],['walk2',17],['walk3',18],['walk4',19],['castQ',20],['castE',22],['castR',23]] as const){
    assert.equal(heroV2Column(manifest,yiUltimatePose(pose,true)),col);assert.equal(yiUltimatePose(pose,false),pose);
  }
  assert.equal(yiUltimatePose('castW',true),'castW');assert.equal(yiUltimatePose('death',true),'death');
});
