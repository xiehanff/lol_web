import {test} from 'node:test';
import assert from 'node:assert/strict';
import type {WebSocket} from 'ws';
import {GameRoom} from '../src/gameRoom.js';
import {computeStats,resetBasicAttack,holdBasicAttackRecovery,applyCC} from '../src/combat.js';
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
test('all existing reset heroes reset only cooldown and retain ordinary windup before real hit',()=>{
  for(const hero of ['vayne','malphite','vi','blitzcrank','garen','leona','akali','lucian','maokai','masteryi','xinzhao','talon'] as const){
    const {room,p,target,send}=fixture(hero);
    p.aaCooldown=1;send({type:'attack',targetId:target.id});resetBasicAttack(p);
    assert.equal(p.aaCooldown,0,hero);
    room.step(DT,false);const aa=basicAttackOf(hero);
    assert.ok(Math.abs(p.aaWindup-Math.min(aa.windupMax,aa.windupFactor/p.stats.as))<1e-8,hero);
    assert.equal(actualAttackCount(room,p.id),0,hero+' must not hit or shoot during windup');
    for(let i=0;i<15&&p.aaWindup>0;i++)room.step(DT,false);
    assert.ok(p.aaWindup<=0,hero);assert.ok(p.aaCooldown>0,hero);
    assert.ok(actualAttackCount(room,p.id)>0,hero+' must actually fire');
  }
});
test('actual reset buffs retain normal first AA windup, not their previous attack cooldown',()=>{
  for(const [hero,skill] of [['vi','E'],['malphite','W'],['blitzcrank','E'],['garen','Q'],['leona','Q'],['xinzhao','Q']] as const){
    const {room,p,target,send}=fixture(hero);send({type:'attack',targetId:target.id});
    p.aaCooldown=1;const hp=target.hp;
    send({type:'cast',skill,targetId:target.id,targetX:target.x,targetY:target.y});
    assert.equal(p.aaCooldown,0,hero);
    room.step(DT,false);
    assert.ok(p.aaWindup>0,hero);assert.equal(target.hp,hp,hero);
    for(let i=0;i<15&&p.aaWindup>0;i++)room.step(DT,false);
    assert.ok(target.hp<hp,hero);
  }
});
test('skill recovery remains authoritative even after multiple resets; next AA starts only at deadline',()=>{
  const {room,p,target,send}=fixture('talon');send({type:'attack',targetId:target.id});
  const at=room.tick;holdBasicAttackRecovery(p,at,.1);resetBasicAttack(p);
  const hp=target.hp;
  for(let i=1;i<3;i++){room.step(DT,false);assert.equal(p.aaWindup,0);assert.ok(target.hp>=hp);resetBasicAttack(p);}
  room.step(DT,false);assert.equal(room.tick,at+3);assert.ok(p.aaWindup>0);assert.ok(target.hp>=hp);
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
