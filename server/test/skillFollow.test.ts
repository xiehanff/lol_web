import {test} from 'node:test';
import assert from 'node:assert/strict';
import type {WebSocket} from 'ws';
import {GameRoom} from '../src/gameRoom.js';
import {computeStats} from '../src/combat.js';
import {executeCast} from '../src/skills.js';
import {DT,LANE_Y,BUSHES} from '../src/constants.js';
import {levelAttackSpeedBonus,basicAttackOf,getSkillGeometry} from '../src/champions.js';
import type {ChampionId} from '../src/champions.js';
function player(room:GameRoom,hero:ChampionId,team:'blue'|'red',x:number){
 const ws={readyState:1,send(){}} as unknown as WebSocket;
 const id=room.handleConnect(ws);room.handleMessage(id,JSON.stringify({type:'join',username:hero,championId:hero,team}));
 const p=room.players.get(id)!;p.level=6;p.ranks={Q:1,W:1,E:1,R:1};computeStats(p,room);p.hp=p.stats.maxHp;p.mp=p.stats.maxMp;p.x=x;p.y=LANE_Y;return p;
}
function step(room:GameRoom,seconds:number){for(let i=0;i<Math.ceil(seconds/DT);i++)room.step(DT);}
test('a skill hit auto follows the enemy champion; entering unseen bush clears movement immediately',()=>{
 const room=new GameRoom(),p=player(room,'lux','blue',3000),e=player(room,'vi','red',3400);
 assert.ok(executeCast(room,p,'Q',3500,LANE_Y));step(room,.65);
 assert.equal(p.attackTargetId,e.id);assert.ok(p.x>3000);
 const bush=BUSHES[0];e.x=bush.x+50;e.y=bush.y+50;e.bushRevealTimer=0;e.inBush=true;
 const x=p.x,y=p.y;room.step(DT);
 assert.equal(p.attackTargetId,null);assert.equal(p.moveTarget,null);assert.equal(p.x,x);assert.equal(p.y,y);
});
test('new movement invalidates old delayed skill hit even if a subsequent shield is cast',()=>{
 const room=new GameRoom(),p=player(room,'lux','blue',3000),e=player(room,'vi','red',3370);
 assert.ok(executeCast(room,p,'Q',3500,LANE_Y));
 room.handleMessage(p.id,JSON.stringify({type:'move',x:2800,y:LANE_Y}));
 assert.ok(executeCast(room,p,'W',2800,LANE_Y));step(room,.7);
 assert.equal(p.attackTargetId,null);assert.ok(p.x<3000);
 assert.ok(e.hp<e.stats.maxHp);
});
test('recent primary attack enables generic W follow after cast; stop overrides the attack',()=>{
 const room=new GameRoom(),p=player(room,'malphite','blue',3000),e=player(room,'vi','red',3060);
 room.firePlayerAutoAttack(p,e,false);
 assert.ok(executeCast(room,p,'W'));room.step(DT);
 assert.equal(p.attackTargetId,e.id);
 room.handleMessage(p.id,JSON.stringify({type:'stop'}));room.step(DT);
 assert.equal(p.attackTargetId,null);assert.equal(p.moveTarget,null);
});
test('ADC level curve increases later level increments, non-ADC remains linear; Lucian Q matches AA',()=>{
 for(const id of ['vayne','ashe','lucian'] as const){
  const early=levelAttackSpeedBonus(id,4)-levelAttackSpeedBonus(id,3);
  const late=levelAttackSpeedBonus(id,18)-levelAttackSpeedBonus(id,17);
  assert.ok(late>early);assert.ok(levelAttackSpeedBonus(id,18)>.9);
 }
 assert.equal(getSkillGeometry('lucian','Q')?.range,basicAttackOf('lucian').range);
 assert.ok(Math.abs((levelAttackSpeedBonus('vi',18)-levelAttackSpeedBonus('vi',17))-(levelAttackSpeedBonus('vi',4)-levelAttackSpeedBonus('vi',3)))<1e-9);
});

test('instant self-buffs do not replace active explicit movement with a stale basic attack target',()=>{
 for(const [hero,skill] of [['malphite','W'],['garen','Q'],['vi','E']] as const){
  const room=new GameRoom(),p=player(room,hero,'blue',3000),e=player(room,'vi','red',3060);
  room.firePlayerAutoAttack(p,e,false);
  room.handleMessage(p.id,JSON.stringify({type:'move',x:2750,y:LANE_Y}));room.step(DT);
  const start=p.x,goal=p.moveTarget?.x,hp=e.hp;
  assert.ok(executeCast(room,p,skill),hero);
  for(let i=0;i<8;i++){
   const x=p.x;room.step(DT);
   assert.ok(p.x<x,`${hero} skill interrupted walking`);
   assert.equal(p.moveTarget?.x,goal);assert.equal(p.attackTargetId,null);
  }
  assert.ok(p.x<start);assert.ok(e.hp>=hp);
 }
});