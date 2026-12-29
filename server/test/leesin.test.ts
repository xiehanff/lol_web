import {test} from 'node:test';
import assert from 'node:assert/strict';
import type {WebSocket} from 'ws';
import {GameRoom} from '../src/gameRoom.js';
import {applyCC,computeStats} from '../src/combat.js';
import {executeCast,updatePlayerDash,updateUnitKnockback} from '../src/skills.js';
import type {ChampionId} from '../src/champions.js';
import {DT,LANE_Y} from '../src/constants.js';
import {leesinKit} from '../src/leesinSkills.js';
import config from '../src/config/leesin.json' with {type:'json'};

const P=config.skills.P.params,Q=config.skills.Q.params,W=config.skills.W.params;
const E=config.skills.E.params,R=config.skills.R.params;
function player(room:GameRoom,championId:ChampionId,team:'blue'|'red',x:number,y=LANE_Y){
  const ws={readyState:1,send(){}} as unknown as WebSocket;
  const id=room.handleConnect(ws);
  room.handleMessage(id,JSON.stringify({type:'join',username:id,championId,team}));
  const p=room.players.get(id)!;
  assert.equal(p.championId,championId);
  p.ranks={Q:1,W:1,E:1,R:1};p.level=6;p.x=x;p.y=y;
  computeStats(p,room);
  p.hp=p.stats.maxHp;p.mp=p.stats.maxMp;
  return p;
}
function step(room:GameRoom,seconds:number){
  for(let i=0;i<Math.ceil(seconds/DT);i++)room.step(DT);
}
function finishDash(room:GameRoom,p:ReturnType<typeof player>){
  for(let i=0;i<90&&p.dash;i++)updatePlayerDash(room,p,DT);
  assert.equal(p.dash,null);
}

test('Lee Sin uses fixed energy, each successful cast grants two faster AAs, no AA reset or tower refunds',()=>{
  const room=new GameRoom(),p=player(room,'leesin','blue',3000);
  const enemy=player(room,'vayne','red',3070);
  assert.equal(p.stats.maxMp,config.baseStats.mp);
  const regularAs=p.stats.as;
  p.mp=100;p.aaCooldown=.5;
  assert.ok(executeCast(room,p,'W'));
  assert.equal(p.aaCooldown,.5);
  assert.equal(p.mp,100-W.mana);
  assert.equal(p.heroState.leePCharges,P.attackCount);
  computeStats(p,room);
  assert.ok(p.stats.as>regularAs);
  const tower=room.structures.get('red_turret')!;
  room.firePlayerAutoAttack(p,tower,false);
  assert.equal(p.heroState.leePCharges,P.attackCount);
  assert.equal(p.mp,100-W.mana);
  room.firePlayerAutoAttack(p,enemy,false);
  assert.equal(p.mp,100-W.mana+P.firstEnergyRefund);
  assert.equal(p.heroState.leePCharges,1);
  room.firePlayerAutoAttack(p,enemy,false);
  assert.equal(p.mp,100-W.mana+P.firstEnergyRefund+P.secondEnergyRefund);
  assert.equal(p.heroState.leePCharges,0);
  computeStats(p,room);
  assert.ok(Math.abs(p.stats.as-regularAs)<.00001);
});

test('Lee Q marks the first hit only, Q2 enforces range/root, shows recast cost and chases that target',()=>{
  const room=new GameRoom(),p=player(room,'leesin','blue',3000);
  const first=player(room,'vayne','red',3150),far=player(room,'vi','red',3290);
  const farHp=far.hp;
  assert.ok(executeCast(room,p,'Q',3500,LANE_Y));
  assert.equal(p.mp,config.baseStats.mp-Q.mana);
  assert.equal(p.heroTarget,undefined);
  step(room,.3);
  assert.equal(p.heroTarget,first.id);
  assert.equal(far.hp,farHp);
  const state=room.buildSkillState(p,'Q');
  assert.equal(state.cd,0);
  assert.equal(state.manaCost,Q.recastMana);
  assert.deepEqual(state.markedCast,{targetId:first.id,range:Q.recastRange});
  first.x=p.x+Q.recastRange+first.radius+10;
  const energy=p.mp,cd=p.cooldowns.Q;
  assert.equal(executeCast(room,p,'Q',far.x,far.y,far.id),false);
  assert.equal(p.mp,energy);assert.equal(p.cooldowns.Q,cd);
  first.x=3150;applyCC(room,p,'root',1,0,far.id);
  assert.equal(executeCast(room,p,'Q',far.x,far.y,far.id),false);
  assert.equal(p.mp,energy);
  p.rootRemaining=0;
  const firstHp=first.hp;
  assert.ok(executeCast(room,p,'Q',far.x,far.y,far.id));
  assert.equal(p.mp,energy-Q.recastMana);assert.equal(p.cooldowns.Q,cd);
  assert.equal(p.dash?.targetId,first.id);
  assert.equal(p.heroTarget,undefined);
  finishDash(room,p);
  assert.ok(first.hp<firstHp);
  assert.equal(far.hp,farHp);
  assert.ok(room.buildSkillState(p,'Q').cd>0);
});

test('Lee Q misses cannot recast and expired/dead marks never dash or spend recast energy',()=>{
  const room=new GameRoom(),p=player(room,'leesin','blue',3000);
  const target=player(room,'vayne','red',3140,LANE_Y+200);
  assert.ok(executeCast(room,p,'Q',3500,LANE_Y));step(room,.4);
  assert.equal(p.heroTarget,undefined);
  let before=p.mp;
  assert.equal(executeCast(room,p,'Q',target.x,target.y,target.id),false);
  assert.equal(p.mp,before);
  p.cooldowns.Q=0;target.y=LANE_Y;
  assert.ok(executeCast(room,p,'Q',3500,LANE_Y));step(room,.3);
  assert.equal(p.heroTarget,target.id);
  step(room,Q.recastWindow+.1);
  assert.equal(p.heroTarget,undefined);
  before=p.mp;
  assert.equal(executeCast(room,p,'Q',target.x,target.y,target.id),false);
  assert.equal(p.mp,before);
  p.cooldowns.Q=0;
  assert.ok(executeCast(room,p,'Q',3500,LANE_Y));step(room,.3);
  assert.equal(p.heroTarget,target.id);target.alive=false;
  before=p.mp;
  assert.equal(executeCast(room,p,'Q',target.x,target.y,target.id),false);
  assert.equal(p.mp,before);assert.equal(p.heroTarget,undefined);
});

test('Lee Q2 does not hit a target behind collision terrain',()=>{
  const room=new GameRoom(),tower=room.structures.get('blue_turret')!.x,p=player(room,'leesin','blue',tower-100);
  const behind=player(room,'vayne','red',tower+100);
  // The outer turret lies between these positions. Q projectile can mark across
  // it, but the terrain-limited dash cannot reach the target.
  assert.ok(executeCast(room,p,'Q',tower+200,LANE_Y));
  step(room,.3);assert.equal(p.heroTarget,behind.id);
  const hp=behind.hp;
  assert.ok(executeCast(room,p,'Q'));
  finishDash(room,p);
  assert.equal(behind.hp,hp);
  assert.ok(p.x<tower);
});

test('Lee W self shield and actual ally arrival, no distant shield on terrain-blocked dash, W2 healing',()=>{
  const room=new GameRoom(),p=player(room,'leesin','blue',3000);
  const ally=player(room,'vayne','blue',3200),enemy=player(room,'vi','red',3250);
  p.hp=200;
  assert.ok(executeCast(room,p,'W',ally.x,ally.y,ally.id));
  assert.ok(p.shields.some(s=>s.amount===W.shield[0]));
  assert.equal(ally.shields.length,0);
  assert.equal(p.attackTargetId,null);
  assert.equal(room.buildSkillState(p,'W').manaCost,W.recastMana);
  finishDash(room,p);
  assert.ok(ally.shields.some(s=>s.amount===W.shield[0]));
  assert.ok(executeCast(room,p,'W'));
  assert.equal(p.heroState.leeWRemaining,0);
  assert.equal(p.heroState.leeWLifestealRemaining,W.lifestealDuration);
  const hp=p.hp,enemyHp=enemy.hp;
  room.firePlayerAutoAttack(p,enemy,false);
  assert.ok(enemy.hp<enemyHp);
  assert.ok(Math.abs(p.hp-hp-(enemyHp-enemy.hp)*W.lifestealPct[0])<.001);

  const room2=new GameRoom(),tower=room2.structures.get('blue_turret')!.x,p2=player(room2,'leesin','blue',tower-100);
  const blockedAlly=player(room2,'vayne','blue',tower+100);
  assert.ok(executeCast(room2,p2,'W',blockedAlly.x,blockedAlly.y,blockedAlly.id));
  finishDash(room2,p2);
  assert.equal(blockedAlly.shields.length,0);
});

test('Lee E2 slows only live marked targets within recast range; miss never enables recast',()=>{
  const room=new GameRoom(),p=player(room,'leesin','blue',3000);
  const a=player(room,'vayne','red',3110),b=player(room,'vayne','red',3060,LANE_Y+60);
  const outsider=player(room,'vi','red',3400);
  assert.ok(executeCast(room,p,'E'));
  assert.ok(p.heroMarks.has(a.id));assert.ok(p.heroMarks.has(b.id));
  assert.ok(!p.heroMarks.has(outsider.id));
  outsider.x=3100;b.x=3400;b.y=LANE_Y;
  assert.equal(room.buildSkillState(p,'E').geometry?.range,E.recastRange);
  assert.ok(executeCast(room,p,'E'));
  assert.equal(a.slowPct,E.slowPct[0]);
  assert.equal(b.slowPct,0);assert.equal(outsider.slowPct,0);
  assert.equal(p.heroMarks.size,0);assert.equal(p.heroState.leeERemaining,0);
  p.cooldowns.E=0;a.x=b.x=outsider.x=3400;
  assert.ok(executeCast(room,p,'E'));
  assert.equal(p.heroState.leeERemaining,0);
  assert.ok(room.buildSkillState(p,'E').cd>0);
});

test('Lee R kicks away primary, path hits each champion once, ignores off-axis and terrain beyond solid tower',()=>{
  const room=new GameRoom(),p=player(room,'leesin','blue',3000);
  const primary=player(room,'vayne','red',3090);
  const secondary=player(room,'vi','red',3210),off=player(room,'vayne','red',3210,LANE_Y+180);
  const first=primary.hp,second=secondary.hp,offHp=off.hp;
  assert.ok(executeCast(room,p,'R',primary.x,primary.y,primary.id));
  assert.ok(primary.hp<first);assert.ok(secondary.hp<second);
  assert.equal(secondary.ccHardType,'knockup');assert.equal(off.hp,offHp);
  assert.ok(primary.knockback);
  for(let i=0;i<90&&primary.knockback;i++)updateUnitKnockback(room,primary,DT);
  assert.equal(primary.knockback,null);assert.ok(Math.abs(primary.x-3090-R.knockbackDistance)<1);

  const room2=new GameRoom(),tower=room2.structures.get('blue_turret')!.x,p2=player(room2,'leesin','blue',tower-190);
  const beforeTower=player(room2,'vayne','red',tower-100),afterTower=player(room2,'vi','red',tower+100);
  const hp=afterTower.hp;
  assert.ok(executeCast(room2,p2,'R',beforeTower.x,beforeTower.y,beforeTower.id));
  assert.equal(afterTower.hp,hp);assert.equal(afterTower.ccHardType,null);
  assert.ok(beforeTower.knockback&&beforeTower.knockback.maxDist<R.knockbackDistance);
});

test('Lee temporary state is reset and an unstoppable primary cannot cause phantom kick damage',()=>{
  const room=new GameRoom(),p=player(room,'leesin','blue',3000);
  const primary=player(room,'vayne','red',3090),second=player(room,'vi','red',3210);
  primary.unstoppable=true;
  const hp=second.hp;
  assert.ok(executeCast(room,p,'R',primary.x,primary.y,primary.id));
  assert.equal(primary.knockback,null);assert.equal(second.hp,hp);
  p.heroTarget=primary.id;p.heroState.leeQRemaining=3;
  p.heroMarks.set(primary.id,room.time+3);p.heroState.leeERemaining=3;
  p.heroState.leeWRemaining=3;
  leesinKit.reset?.(p);
  assert.equal(p.heroTarget,undefined);assert.equal(p.heroMarks.size,0);
  assert.equal(p.heroState.leeQRemaining,0);assert.equal(p.heroState.leeERemaining,0);
  assert.equal(p.heroState.leeWRemaining,0);assert.equal(p.heroState.leePCharges,0);
});

test('Lee Q reaches the extended range and Q2 retains pursuit margin',()=>{
  const room=new GameRoom(),p=player(room,'leesin','blue',3000);
  const enemy=player(room,'vayne','red',p.x+Q.range);
  const hp=enemy.hp;
  assert.equal(room.buildSkillState(p,'Q').geometry?.range,Q.range);
  assert.ok(executeCast(room,p,'Q',p.x+Q.range,p.y));
  step(room,Q.range/Q.speed+.12);
  assert.ok(enemy.hp<hp);
  assert.equal(p.heroTarget,enemy.id);
  enemy.x=p.x+Q.recastRange-1;
  assert.equal(room.buildSkillState(p,'Q').geometry?.range,Q.recastRange);
  assert.ok(executeCast(room,p,'Q',enemy.x,enemy.y,enemy.id));
  assert.equal(p.dash?.targetId,enemy.id);
});
