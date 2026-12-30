import {test} from 'node:test';
import assert from 'node:assert/strict';
import type {WebSocket} from 'ws';
import {GameRoom} from '../src/gameRoom.js';
import {applyDamage,applyCC,computeStats} from '../src/combat.js';
import {spawnMinionWave} from '../src/roomWorld.js';
import {executeCast,updatePlayerDash,targetedCastRange} from '../src/skills.js';
import type {ChampionId} from '../src/champions.js';
import {DT,LANE_Y} from '../src/constants.js';
import config from '../src/config/xinzhao.json' with {type:'json'};
const P=config.skills.P.params,Q=config.skills.Q.params,W=config.skills.W.params;
const E=config.skills.E.params,R=config.skills.R.params;
function player(room:GameRoom,championId:ChampionId,team:'red'|'blue',x:number,y=LANE_Y){
  const ws={readyState:1,send(){}} as unknown as WebSocket;
  const id=room.handleConnect(ws);
  room.handleMessage(id,JSON.stringify({type:'join',username:id,championId,team}));
  const p=room.players.get(id)!;
  assert.equal(p.championId,championId);
  p.ranks={Q:1,W:1,E:1,R:1};
  p.x=x;p.y=y;p.level=6;computeStats(p,room);p.hp=700;p.mp=1000;
  return p;
}
test('Xin Q resets AA and grants exactly three strikes, third knocks up and passive heals',()=>{
  const room=new GameRoom(),p=player(room,'xinzhao','blue',3000);
  const enemy=player(room,'vayne','red',3070);
  p.aaCooldown=1;p.aaWindup=.1;p.aaWindupTargetId=enemy.id;
  p.cooldowns.W=5;p.cooldowns.E=5;p.hp=100;
  assert.equal(executeCast(room,p,'Q'),true);
  assert.equal(p.aaCooldown,0);
  assert.equal(p.aaWindup,0);
  assert.equal(p.heroState.qCharges,Q.attackCount);
  for(let i=0;i<Q.attackCount;i++)room.firePlayerAutoAttack(p,enemy,false);
  assert.equal(p.heroState.qCharges,0);
  assert.equal(enemy.ccHardType,'knockup');
  assert.equal(enemy.ccHardRemaining,Q.knockupDuration);
  assert.equal(p.cooldowns.Q,Q.cd[0]-Q.attackCount*Q.attackCooldownRefund);
  assert.equal(p.cooldowns.W,5-Q.attackCount*Q.otherCooldownRefund);
  assert.equal(p.cooldowns.E,5-Q.attackCount*Q.otherCooldownRefund);
  assert.equal(p.heroState.passiveStacks,0);
  assert.ok(p.hp>=100+P.healBase);
  assert.equal(p.heroTarget,enemy.id);
});
test('Xin W hits near slash and far thrust but not off-axis, marks a hero',()=>{
  const room=new GameRoom(),p=player(room,'xinzhao','blue',3000);
  const near=player(room,'vayne','red',3070);
  const far=player(room,'vi','red',3260);
  const off=player(room,'vayne','red',3200,LANE_Y+200);
  assert.equal(executeCast(room,p,'W',3400,LANE_Y),true);
  assert.ok(near.hp<700);
  assert.equal(far.hp,700);
  assert.equal(p.heroTarget,undefined);
  for(let i=0;i<Math.ceil(W.thrustDelay/DT);i++)room.step(DT);
  assert.ok(700-near.hp>700-far.hp);
  assert.ok(far.hp<700);
  assert.ok(far.slowRemaining>W.slowDuration-DT*2);
  assert.ok(off.hp>=700);
  assert.equal(p.heroTarget,near.id);
});
test('Xin E grants buff and damage only when terrain-safe dash reaches target',()=>{
  const room=new GameRoom(),p=player(room,'xinzhao','blue',3000);
  const enemy=player(room,'vayne','red',3200);
  assert.equal(executeCast(room,p,'E',enemy.x,enemy.y,enemy.id),true);
  for(let i=0;i<90&&p.dash;i++)updatePlayerDash(room,p,DT);
  assert.equal(p.dash,null);
  assert.ok(enemy.hp<700);
  assert.equal(p.heroState.eAsPct,E.asBonusPct[0]);
  assert.equal(p.heroTarget,enemy.id);
  const room2=new GameRoom(),tower=room2.structures.get('blue_turret')!.x,p2=player(room2,'xinzhao','blue',tower-100);
  const behind=player(room2,'vayne','red',tower+100);
  assert.equal(executeCast(room2,p2,'E',behind.x,behind.y,behind.id),true);
  for(let i=0;i<90&&p2.dash;i++)updatePlayerDash(room2,p2,DT);
  assert.equal(p2.dash,null);
  assert.equal(behind.hp,700);
  assert.equal(p2.heroState.eAsRemaining??0,0);
});
test('Xin R spares challenged hero from displacement and blocks distant damage except towers',()=>{
  const room=new GameRoom(),p=player(room,'xinzhao','blue',3000);
  const marked=player(room,'vayne','red',3070);
  const unmarked=player(room,'vi','red',3000,LANE_Y+100);
  const far=player(room,'vayne','red',3400);
  p.heroTarget=marked.id;p.heroState.challengeRemaining=3;
  assert.equal(executeCast(room,p,'R'),true);
  assert.equal(p.heroState.rRemaining,R.duration);
  assert.equal(marked.knockback,null);
  assert.ok(unmarked.knockback);
  const hp=p.hp;
  applyDamage(room,far,p,100,'physical','aa');
  assert.equal(p.hp,hp);
  applyDamage(room,marked,p,100,'physical','aa');
  assert.ok(p.hp<hp);
  const after=p.hp;
  const tower=room.structures.get('red_turret')!;
  applyDamage(room,tower,p,100,'physical','turret');
  assert.ok(p.hp<after);
});

test('Xin W second hit has a real dodge window and uses the original direction',()=>{
  const room=new GameRoom(),p=player(room,'xinzhao','blue',3000);
  const near=player(room,'vayne','red',3070),far=player(room,'vi','red',3260);
  const newcomer=player(room,'ashe','red',3200,LANE_Y+160);
  assert.equal(executeCast(room,p,'W',3400,LANE_Y),true);
  const hp=near.hp;
  assert.ok(hp<700);assert.equal(far.hp,700);
  assert.ok(room.effects.some(e=>e.kind==='hero_line'&&e.telegraph&&e.duration===W.thrustDelay));
  far.y+=160;near.y+=160;newcomer.y=LANE_Y;
  for(let i=0;i<Math.ceil(W.thrustDelay/DT)+1;i++)room.step(DT);
  assert.ok(near.hp>=hp);assert.ok(far.hp>=700);
  assert.ok(newcomer.hp<700);assert.equal(p.heroTarget,newcomer.id);
});
test('Xin W mark extends only corresponding E target to 1.5x; snapshot and pending range agree',()=>{
  const room=new GameRoom(),p=player(room,'xinzhao','blue',3000);
  const marked=player(room,'vayne','red',3300),other=player(room,'vi','red',3450,LANE_Y+350);
  assert.ok(executeCast(room,p,'W',3400,LANE_Y));
  for(let i=0;i<Math.ceil(W.castSeconds/DT)+1;i++)room.step(DT);
  marked.x=3400;
  const ext=E.range*E.markedRangeMultiplier;
  assert.equal(targetedCastRange(p,'E',marked.id,room.time),ext);
  assert.equal(targetedCastRange(p,'E',other.id,room.time),E.range);
  assert.deepEqual(room.buildSkillState(p,'E').markedCast,{targetId:marked.id,range:ext});
  assert.equal(executeCast(room,p,'E',other.x,other.y,other.id),false);
  assert.equal(p.pendingCast?.targetId,other.id);
  p.pendingCast={skill:'E',targetId:marked.id};
  room.step(DT);
  assert.ok(p.dash);
  assert.equal(p.pendingCast,null);
});
test('Xin W mark expires and ordinary AA challenge does not extend E',()=>{
  const room=new GameRoom(),p=player(room,'xinzhao','blue',3000);
  const enemy=player(room,'vayne','red',3070);
  room.firePlayerAutoAttack(p,enemy,false);
  assert.equal(p.heroTarget,enemy.id);
  assert.equal(targetedCastRange(p,'E',enemy.id,room.time),E.range);
  assert.ok(executeCast(room,p,'W',3400,LANE_Y));
  for(let i=0;i<Math.ceil(W.castSeconds/DT)+1;i++)room.step(DT);
  assert.ok(p.heroMarks.has(enemy.id));
  const expiry=p.heroMarks.get(enemy.id)!;
  room.time=expiry;
  assert.equal(targetedCastRange(p,'E',enemy.id,room.time),E.range);
  assert.equal(room.buildSkillState(p,'E').markedCast,undefined);
});
test('Xin W pending second hit is canceled by hard control or death',()=>{
  for(const die of [false,true]){
    const room=new GameRoom(),p=player(room,'xinzhao','blue',3000),e=player(room,'vayne','red',3260);
    assert.ok(executeCast(room,p,'W',3400,LANE_Y));
    if(die)applyDamage(room,e,p,10000,'true','aa');else applyCC(room,p,'stun',.1);
    for(let i=0;i<Math.ceil(W.thrustDelay/DT)+2;i++)room.step(DT);
    assert.ok(e.hp>=700);assert.equal(p.heroMarks.size,0);
  }
});

test('Xin normal hero AA refunds Q only; minion/building/blocked/invalid AA cannot refund any cooldown',()=>{
  const room=new GameRoom(),p=player(room,'xinzhao','blue',3000),enemy=player(room,'vayne','red',3070);
  p.cooldowns={Q:6,W:7,E:8,R:9};
  room.firePlayerAutoAttack(p,enemy,false);
  assert.deepEqual(p.cooldowns,{Q:6-Q.attackCooldownRefund,W:7,E:8,R:9});
  const expected={...p.cooldowns};
  room.minions.clear();spawnMinionWave(room);
  const minion=[...room.minions.values()].find(m=>m.team==='red')!;minion.x=3050;minion.y=p.y;minion.hp=10000;
  room.firePlayerAutoAttack(p,minion,false);assert.deepEqual(p.cooldowns,expected);
  room.firePlayerAutoAttack(p,room.structures.get('red_turret')!,false);assert.deepEqual(p.cooldowns,expected);
  p.blindRemaining=1;room.firePlayerAutoAttack(p,enemy,false);assert.deepEqual(p.cooldowns,expected);p.blindRemaining=0;
  const pan=player(room,'pantheon','red',3060);assert.ok(executeCast(room,pan,'E',p.x,p.y));const hp=pan.hp;
  room.firePlayerAutoAttack(p,pan,false);assert.equal(pan.hp,hp);assert.deepEqual(p.cooldowns,expected);
});

test('Xin Q empowered hits on minions retain damage, third-hit control and passive but grant no cooldown rewards',()=>{
  const room=new GameRoom(),p=player(room,'xinzhao','blue',3000);
  room.minions.clear();spawnMinionWave(room);
  const minion=[...room.minions.values()].find(m=>m.team==='red')!;minion.x=3050;minion.y=p.y;minion.hp=10000;
  p.hp=100;p.cooldowns.W=7;p.cooldowns.E=8;p.cooldowns.R=9;
  assert.ok(executeCast(room,p,'Q'));const paid={...p.cooldowns},hp=minion.hp;
  for(let i=0;i<Q.attackCount;i++)room.firePlayerAutoAttack(p,minion,false);
  assert.deepEqual(p.cooldowns,paid);assert.equal(p.heroState.qCharges,0);
  assert.ok(minion.hp<hp);assert.equal(minion.ccHardType,'knockup');assert.equal(p.heroState.passiveStacks,0);assert.ok(p.hp>100);
});

test('Xin Q refunds clamp at zero and stale/dead attacker cannot gain cooldown on an old hit',()=>{
  const room=new GameRoom(),p=player(room,'xinzhao','blue',3000),enemy=player(room,'vayne','red',3070);
  assert.ok(executeCast(room,p,'Q'));p.cooldowns.Q=.1;p.cooldowns.W=.1;p.cooldowns.E=.1;
  room.firePlayerAutoAttack(p,enemy,false);assert.equal(p.cooldowns.Q,0);assert.equal(p.cooldowns.W,0);assert.equal(p.cooldowns.E,0);
  p.cooldowns.Q=5;p.cooldowns.W=5;p.cooldowns.E=5;
  applyDamage(room,enemy,p,100000,'true','skill');assert.equal(p.alive,false);
  const expected={...p.cooldowns};room.firePlayerAutoAttack(p,enemy,false);assert.deepEqual(p.cooldowns,expected);
  p.respawnTimer=DT;room.step(DT);assert.equal(p.alive,true);assert.equal(p.heroState.qCharges??0,0);
  const after={...p.cooldowns};room.firePlayerAutoAttack(p,enemy,false);
  assert.equal(p.cooldowns.Q,Math.max(0,after.Q-Q.attackCooldownRefund));assert.equal(p.cooldowns.W,after.W);assert.equal(p.cooldowns.E,after.E);
});
