import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { SnapshotSummonerState,SummonerId } from '../src/protocol';
import { canCastSummoner,DEFAULT_SUMMONERS,needsSummonerAim,selectSummoner,summonSelectionMarkup,summonerHudMarkup } from '../src/summonerUi.ts';
import { summonerAimPoint,summonerCastPayload } from '../src/summonerInput.ts';
function state(id:SummonerId,cd=0):SnapshotSummonerState{
  return{id,name:id,description:'desc',cd,maxCd:60};
}
test('summoner selections cannot duplicate either slot and defaults remain unchanged',()=>{
  assert.deepEqual(selectSummoner(DEFAULT_SUMMONERS,'D','snowball'),DEFAULT_SUMMONERS);
  assert.deepEqual(selectSummoner(DEFAULT_SUMMONERS,'F','flash'),DEFAULT_SUMMONERS);
  assert.deepEqual(selectSummoner(DEFAULT_SUMMONERS,'D','exhaust'),['exhaust','snowball']);
  assert.deepEqual(DEFAULT_SUMMONERS,['flash','snowball']);
  const markup=summonSelectionMarkup(DEFAULT_SUMMONERS);
  assert.equal((markup.match(/data-summoner-choice=/g)||[]).length,10);
  assert.equal((markup.match(/ disabled /g)||[]).length,2);
  assert.equal((markup.match(/aria-pressed="true"/g)||[]).length,2);
});
test('self casts never send aim/target; exhaust accepts champions only; flash/snowball send points',()=>{
  const point={x:42,y:37},player={id:'p_red',kind:'player' as const},minion={id:'m_red',kind:'minion' as const};
  assert.deepEqual(summonerCastPayload('D',state('ghost'),point,player),{type:'cast_summoner',slot:'D'});
  assert.deepEqual(summonerCastPayload('D',state('barrier'),point,player),{type:'cast_summoner',slot:'D'});
  assert.deepEqual(summonerCastPayload('F',state('flash'),point,null),{type:'cast_summoner',slot:'F',targetX:42,targetY:37});
  assert.deepEqual(summonerCastPayload('F',state('snowball'),point,minion),{type:'cast_summoner',slot:'F',targetX:42,targetY:37});
  assert.equal(summonerCastPayload('F',state('exhaust'),point,minion),null);
  assert.deepEqual(summonerCastPayload('F',state('exhaust'),point,player),{type:'cast_summoner',slot:'F',targetId:'p_red'});
});
test('snowball recast is enabled during cooldown, sends server-marked target without aim',()=>{
  const marked={...state('snowball',50),markedCast:{targetId:'marked',range:700},active:true,activeTimer:1};
  assert.equal(canCastSummoner(marked),true);assert.equal(needsSummonerAim(marked),false);
  assert.deepEqual(summonerCastPayload('F',marked,{x:0,y:0},null),{type:'cast_summoner',slot:'F',targetId:'marked'});
  assert.equal(canCastSummoner(state('snowball',50)),false);
  assert.equal(canCastSummoner(state('flash',10)),false);
  assert.equal(summonerCastPayload('D',state('flash',10),{x:0,y:0},null),null);
  const html=summonerHudMarkup({D:state('flash',10),F:marked},true);
  assert.match(html,/data-summoner="D"[^>]*aria-disabled="true"/);
  assert.match(html,/data-summoner="F"[^>]*aria-disabled="false"/);
  assert.match(html,/summoner-recast/);
  assert.equal((summonerHudMarkup({D:state('flash'),F:marked},false).match(/aria-disabled="true"/g)||[]).length,2);
});

test('Snowball first cast continuously projects screen aim into body plane without target lock',()=>{
  const spell=state('snowball'),player={id:'enemy',kind:'player'} as const;
  for(const click of [{x:325,y:244},{x:325,y:285},{x:320,y:300},{x:320,y:205},{x:365,y:244},{x:320,y:320}]){
    const point=summonerAimPoint(spell,click);
    assert.deepEqual(point,{x:click.x,y:click.y+40});
    assert.deepEqual(summonerCastPayload('F',spell,point,player),{type:'cast_summoner',slot:'F',targetX:click.x,targetY:click.y+40});
    assert.deepEqual(summonerCastPayload('F',spell,point,null),{type:'cast_summoner',slot:'F',targetX:click.x,targetY:click.y+40});
  }
  const click={x:325,y:244};
  assert.strictEqual(summonerAimPoint(state('flash'),click),click);
  assert.strictEqual(summonerAimPoint({...spell,markedCast:{targetId:'enemy',range:100}},click),click);
});
