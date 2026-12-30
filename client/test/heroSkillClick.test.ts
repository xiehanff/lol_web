import test from 'node:test';
import assert from 'node:assert/strict';
import {heroSkillClickMode} from '../src/heroSkillClick.ts';
import type {ChampionId,SnapshotPlayer,SnapshotSkillState} from '../src/protocol.ts';
function hero(championId:ChampionId,geometry:SnapshotSkillState['geometry'],rest:Partial<SnapshotSkillState>={}):SnapshotPlayer{
  const skill={rank:1,geometry,...rest} as SnapshotSkillState;
  return {championId,alive:true,skills:{Q:skill,W:skill,E:skill,R:skill}} as SnapshotPlayer;
}
test('HUD uses explicit aim for skills requiring a world point or target, not stale canvas position',()=>{
  for(const kind of ['line','cone','ground','dash','target'] as const){
    assert.equal(heroSkillClickMode(hero('lux',{kind,range:500}),'Q'),'aim');
  }
});
test('self casts, fixed recasts and Lux E detonation remain instant while unlearned/dead skills do nothing',()=>{
  for(const kind of ['area','empower'] as const)assert.equal(heroSkillClickMode(hero('garen',{kind,range:100}),'Q'),'instant');
  assert.equal(heroSkillClickMode(hero('ashe',undefined),'Q'),'instant');
  assert.equal(heroSkillClickMode(hero('leesin',{kind:'target',range:600},{markedCast:{targetId:'mark',range:600}}),'Q'),'instant');
  assert.equal(heroSkillClickMode(hero('lux',{kind:'ground',range:600},{active:true}),'E'),'instant');
  assert.equal(heroSkillClickMode(hero('ahri',{kind:'dash',range:600},{active:true}),'R'),'aim');
  assert.equal(heroSkillClickMode(hero('lux',{kind:'line',range:600},{rank:0}),'Q'),'ignore');
  assert.equal(heroSkillClickMode({...hero('lux',{kind:'line',range:600}),alive:false},'Q'),'ignore');
});
