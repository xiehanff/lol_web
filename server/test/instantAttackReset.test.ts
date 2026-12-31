import {test} from 'node:test';
import assert from 'node:assert/strict';
import type {WebSocket} from 'ws';
import {GameRoom} from '../src/gameRoom.js';
import {computeStats,resetBasicAttack,applyCC} from '../src/combat.js';
import {basicAttackOf,type ChampionId} from '../src/champions.js';
import {DT,LANE_Y} from '../src/constants.js';

function fixture(hero:ChampionId){
  const room=new GameRoom(true);
  const ws={readyState:1,send(){}} as unknown as WebSocket;
  const id=room.handleConnect(ws,true),send=(m:object)=>room.handleMessage(id,JSON.stringify(m));
  send({type:'join',username:'reset QA',championId:hero,team:'blue'});
  const p=room.players.get(id)!;p.x=3000;p.y=LANE_Y;p.level=6;p.ranks={Q:1,W:1,E:1,R:1};computeStats(p,room);
  p.hp=p.stats.maxHp;p.mp=p.stats.maxMp;
  send({type:'dev_dummy',x:3050,y:LANE_Y});
  const target=[...room.players.values()].find(t=>t.trainingDummy)!;
  return{room,p,target,send};
}
function actualAttackCount(room:GameRoom,pid:string){
  return room.effects.filter(e=>e.kind==='dmg').length+room.projectiles.filter(p=>p.ownerId===pid&&p.sourceTag==='aa').length;
}
test('every existing reset hero fires the next legal AA on the very next tick without adding an attack',()=>{
  for(const hero of ['vayne','malphite','vi','blitzcrank','garen','leona','akali','lucian','maokai','masteryi','xinzhao','talon'] as const){
    const {room,p,target,send}=fixture(hero);
    p.aaCooldown=1;send({type:'attack',targetId:target.id});
    resetBasicAttack(p);
    assert.equal(p.aaResetReady,true,hero);
    room.step(DT,false);
    assert.equal(p.aaWindup,0,hero);assert.equal(p.aaWindupTargetId,null,hero);
    assert.equal(p.aaResetReady,false,hero);assert.ok(p.aaCooldown>0,hero);
    assert.ok(actualAttackCount(room,p.id)>0,hero+' must actually fire');
    assert.equal(room.effects.filter(e=>e.kind==='dmg').length+(basicAttackOf(hero).projectile?room.projectiles.filter(t=>t.ownerId===p.id&&t.sourceTag==='aa').length:0),1,hero);
    const hp=target.hp;
    for(let i=0;i<4;i++)room.step(DT,false);
    // No new attack starts before the ordinary attack period.
    assert.equal(p.aaWindup,0,hero);assert.ok(p.aaCooldown>0,hero);
    if(!basicAttackOf(hero).projectile)assert.ok(target.hp>=hp,hero);
  }
});
test('actual instant buff skills consume the shared reset and hit within one legal simulation tick',()=>{
  for(const [hero,skill] of [['vi','E'],['malphite','W'],['blitzcrank','E'],['garen','Q'],['leona','Q'],['xinzhao','Q']] as const){
    const {room,p,target,send}=fixture(hero);send({type:'attack',targetId:target.id});
    p.aaCooldown=1;const hp=target.hp;
    send({type:'cast',skill,targetId:target.id,targetX:target.x,targetY:target.y});
    assert.equal(p.aaResetReady,true,hero);
    room.step(DT,false);
    assert.ok(target.hp<hp,hero);assert.equal(p.aaResetReady,false,hero);
    assert.equal(p.aaWindup,0,hero);assert.ok(p.aaCooldown>0,hero);
  }
});
test('reset cannot bypass hard control, target loss or manual stop; ordinary AA has its original windup',()=>{
  for(const action of ['stop','move','stun','far'] as const){
    const {room,p,target,send}=fixture('talon');send({type:'attack',targetId:target.id});
    resetBasicAttack(p);const hp=target.hp;
    if(action==='stop')send({type:'stop'});
    if(action==='move')send({type:'move',x:2800,y:LANE_Y});
    if(action==='stun')applyCC(room,p,'stun',.5,0,target.id);
    if(action==='far')target.x=3300;
    room.step(DT,false);assert.ok(target.hp>=hp,action);
  }
  const {room,p,target,send}=fixture('talon');send({type:'attack',targetId:target.id});
  room.step(DT,false);assert.ok(p.aaWindup>0);assert.ok(p.aaCooldown>0);
});
