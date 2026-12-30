import {test} from 'node:test';
import assert from 'node:assert/strict';
import type {WebSocket} from 'ws';
import {GameRoom} from '../src/gameRoom.js';
import type {ChampionId} from '../src/champions.js';
import {DT} from '../src/constants.js';
import {applyCC,applyDamage,computeStats,getMagicShield,hasControlShield} from '../src/combat.js';
import {addShield,abilitySnapshot,updateAbilityRuntime,applyCharm} from '../src/heroRuntime.js';
import {startKnockback} from '../src/skillDashes.js';
import {spawnMinionWave} from '../src/roomWorld.js';
import {executeCast} from '../src/skills.js';
import type {PlayerEntity} from '../src/types.js';
import config from '../src/config/morgana.json' with {type:'json'};
const {P:{params:P},Q:{params:Q},W:{params:W},E:{params:E},R:{params:R}}=config.skills;
const near=(actual:number,expected:number)=>assert.ok(Math.abs(actual-expected)<1e-6,`${actual} != ${expected}`);
function player(room:GameRoom,id:ChampionId,team:'blue'|'red',x:number,y=780):PlayerEntity{
  const pid=room.handleConnect({readyState:1,send(){}} as unknown as WebSocket);
  room.handleMessage(pid,JSON.stringify({type:'join',username:id,championId:id,team}));
  const p=room.players.get(pid)!;assert.equal(p.championId,id);
  p.level=6;p.ranks={Q:1,W:1,E:1,R:1};p.x=x;p.y=y;computeStats(p,room);p.hp=p.stats.maxHp;p.mp=p.stats.maxMp;
  return p;
}
function step(room:GameRoom,seconds:number){for(let i=0;i<Math.ceil(seconds/DT);i++)room.step(DT);}

test('Morgana Q is a traveling first-hit projectile, not an instant area or piercing root',()=>{
  const room=new GameRoom(),p=player(room,'morgana','blue',3000),first=player(room,'vayne','red',3180),
    behind=player(room,'ashe','red',3380),side=player(room,'lux','red',3250,890);
  assert.ok(executeCast(room,p,'Q',3500,780));
  assert.equal(abilitySnapshot(room,'blue').projectiles[0].visual,'morgana_q');
  step(room,.07);assert.equal(first.rootRemaining,0);
  step(room,.35);
  assert.ok(first.rootRemaining>0&&first.rootRemaining<=Q.rootDuration[0]);
  assert.ok(first.hp<first.stats.maxHp);assert.equal(behind.hp,behind.stats.maxHp);assert.equal(side.hp,side.stats.maxHp);
  assert.equal(behind.rootRemaining,0);
});

test('Morgana P heals solely for actual own HP damage and refunds W once per qualifying hit',()=>{
  const room=new GameRoom(),p=player(room,'morgana','blue',3000),enemy=player(room,'vayne','red',3200);
  p.hp-=250;p.cooldowns.W=10;
  const hp=p.hp,enemyHp=enemy.hp;
  addShield(enemy,1000,5);
  assert.ok(executeCast(room,p,'Q',enemy.x,enemy.y));updateAbilityRuntime(room,1);
  near(enemy.hp,enemyHp);near(p.hp,hp);near(p.cooldowns.W,10);
  enemy.shields=[];p.cooldowns.Q=0;
  const prior=enemy.hp;
  assert.ok(executeCast(room,p,'Q',enemy.x,enemy.y));updateAbilityRuntime(room,1);
  const lost=prior-enemy.hp;
  assert.ok(lost>0);
  near(p.hp,hp+lost*P.healRatio);near(p.cooldowns.W,10*(1-P.wRefundPct));
});

test('Morgana P ignores allied Leona proc damage, cannon only among minions, and overkill',()=>{
  const room=new GameRoom(),p=player(room,'morgana','blue',3000),enemy=player(room,'vayne','red',3200),
    leona=player(room,'leona','blue',2950);
  p.hp-=300;const before=p.hp;
  leona.heroMarks.set(enemy.id,room.time+2);
  p.cooldowns.W=10;
  assert.ok(executeCast(room,p,'Q',enemy.x,enemy.y));updateAbilityRuntime(room,1);
  const ownDamage=Q.damage[0]*(1+p.stats.skillAmpPct)*100/(100+enemy.stats.mr);
  near(p.hp-before,ownDamage*P.healRatio);
  assert.ok(enemy.stats.maxHp-enemy.hp>ownDamage);
  enemy.x=3800;
  spawnMinionWave(room);
  const ordinary=[...room.minions.values()].find(m=>m.team==='red')!;
  room.minions.clear();room.minions.set(ordinary.id,ordinary);ordinary.x=3200;ordinary.y=780;
  const oldHp=p.hp;p.cooldowns.Q=0;p.cooldowns.W=10;
  assert.ok(executeCast(room,p,'Q',ordinary.x,ordinary.y));updateAbilityRuntime(room,1);
  near(p.hp,oldHp);near(p.cooldowns.W,10);
  ordinary.minionType='cannon';ordinary.hp=5;p.cooldowns.Q=0;const oldMax=p.stats.maxHp;
  assert.ok(executeCast(room,p,'Q',ordinary.x,ordinary.y));updateAbilityRuntime(room,1);
  assert.equal(ordinary.alive,false);
  // Last-hit growth can increase max HP independently; isolate it using the
  // actual growth delta of the same player.
  near(p.hp-oldHp-(p.stats.maxHp-oldMax),5*P.healRatio);
  near(p.cooldowns.W,10*(1-P.wRefundPct));
});

test('Morgana W delays until a tick, damages continuously, increases damage on missing HP, and expires',()=>{
  const room=new GameRoom(),p=player(room,'morgana','blue',3000);
  const healthy=player(room,'vayne','red',3270,745),injured=player(room,'vayne','red',3270,815),
    outside=player(room,'vayne','red',3500,780);
  injured.hp=injured.stats.maxHp*.5;
  const h=healthy.hp,i=injured.hp,o=outside.hp;
  assert.ok(executeCast(room,p,'W',3270,780));
  assert.equal(abilitySnapshot(room,'blue').zones[0].visual,'morgana_w');
  updateAbilityRuntime(room,W.tickSeconds*.5);near(healthy.hp,h);near(injured.hp,i);
  updateAbilityRuntime(room,W.tickSeconds*.5);
  assert.ok(h-healthy.hp>0);near((i-injured.hp)/(h-healthy.hp),1+W.maxMissingHpBonus*.5);
  const after=healthy.hp;
  updateAbilityRuntime(room,W.duration);
  assert.ok(healthy.hp<after);near(outside.hp,o);
  let expected=h;
  for(let tick=0;tick<W.duration/W.tickSeconds;tick++)expected-=W.damage[0]*(1+W.maxMissingHpBonus*(1-expected/healthy.stats.maxHp))*(1+p.stats.skillAmpPct)*100/(100+healthy.stats.mr);
  near(healthy.hp,expected);
  assert.equal(abilitySnapshot(room,'blue').zones.length,0);
  const ended=healthy.hp;updateAbilityRuntime(room,1);near(healthy.hp,ended);
});

test('Morgana E validates ally only and grants magic-only control shield; existing control stays',()=>{
  const room=new GameRoom(),p=player(room,'morgana','blue',3000),
    ally=player(room,'lux','blue',3150),enemy=player(room,'vayne','red',3100),far=player(room,'ashe','blue',3600);
  const mana=p.mp;
  assert.equal(executeCast(room,p,'E',enemy.x,enemy.y,enemy.id),false);
  assert.equal(executeCast(room,p,'E',far.x,far.y,far.id),false);near(p.mp,mana);
  applyCC(room,ally,'root',.5,0,enemy.id);
  assert.ok(executeCast(room,p,'E',ally.x,ally.y,ally.id));
  assert.ok(hasControlShield(ally));near(getMagicShield(ally),E.shield[0]);
  near(ally.rootRemaining,.5);
  assert.equal(applyCC(room,ally,'root',2,0,enemy.id),false);near(ally.rootRemaining,.5);
  assert.equal(applyCC(room,ally,'stun',2,0,enemy.id),false);assert.equal(ally.ccHardRemaining,0);
  assert.equal(applyCharm(room,enemy,ally,1,.3),false);
  startKnockback(room,ally,enemy.x,enemy.y,100,false,0,enemy.id);assert.equal(ally.knockback,null);
  const hp=ally.hp;
  applyDamage(room,enemy,ally,20,'physical','aa');assert.ok(ally.hp<hp);near(getMagicShield(ally),E.shield[0]);
  applyDamage(room,enemy,ally,20,'true','aa');near(getMagicShield(ally),E.shield[0]);
  applyDamage(room,enemy,ally,1000,'magic','skill');assert.ok(!hasControlShield(ally));
  assert.equal(applyCC(room,ally,'stun',1,0,enemy.id),true);
});

test('Morgana E self-cast expires naturally and cannot grant new CC immunity afterward',()=>{
  const room=new GameRoom(),p=player(room,'morgana','blue',3000),enemy=player(room,'ashe','red',3300);
  assert.ok(executeCast(room,p,'E'));assert.ok(hasControlShield(p));
  step(room,E.duration+.1);assert.ok(!hasControlShield(p));
  assert.equal(applyCC(room,p,'slow',1,.4,enemy.id),true);
});

test('Morgana R only links original nearby champions, follows moving caster, and breaks links permanently',()=>{
  const room=new GameRoom(),p=player(room,'morgana','blue',3000),
    stay=player(room,'vayne','red',3130),escape=player(room,'ashe','red',3020,820),
    late=player(room,'lux','red',3450);
  const before=stay.hp;
  assert.ok(executeCast(room,p,'R'));
  assert.ok(stay.hp<before);assert.ok(escape.hp<escape.stats.maxHp);assert.equal(late.hp,late.stats.maxHp);
  let zone=abilitySnapshot(room,'blue').zones.find(z=>z.visual==='morgana_r')!;
  assert.equal(zone.ownerId,p.id);assert.equal(zone.radius,R.breakRadius);
  assert.deepEqual(new Set(zone.linkedTargetIds),new Set([stay.id,escape.id]));
  escape.y=1150;late.x=3120;late.y=700;
  room.handleMessage(p.id,JSON.stringify({type:'move',x:3050,y:780}));
  step(room,.5);
  zone=abilitySnapshot(room,'blue').zones.find(z=>z.visual==='morgana_r')!;
  near(zone.x,p.x);near(zone.y,p.y);assert.ok(p.x>3000);
  assert.deepEqual(zone.linkedTargetIds,[stay.id]);
  escape.y=880;const escapeHp=escape.hp,stayHp=stay.hp;
  step(room,R.duration-.5+.1);
  assert.ok(stay.hp<stayHp);assert.equal(stay.ccHardType,'stun');
  assert.ok(escape.hp>=escapeHp);assert.equal(escape.ccHardRemaining,0);
  near(late.hp,late.stats.maxHp);assert.equal(p.heroMarks.size,0);
  assert.ok(!abilitySnapshot(room,'blue').zones.some(z=>z.visual==='morgana_r'));
});

test('Morgana R visibility loss breaks links; death and disconnect prevent delayed damage',()=>{
  const room=new GameRoom(),p=player(room,'morgana','blue',3000),enemy=player(room,'vayne','red',3120);
  assert.ok(executeCast(room,p,'R'));enemy.invisibleRemaining=1;
  step(room,.1);assert.ok(!p.heroMarks.has(enemy.id));assert.ok(!abilitySnapshot(room,'blue').zones.some(z=>z.visual==='morgana_r'));
  p.cooldowns.R=0;enemy.invisibleRemaining=0;assert.ok(executeCast(room,p,'R'));
  const hp=enemy.hp;
  applyDamage(room,enemy,p,100000,'true','skill');
  assert.equal(p.alive,false);assert.equal(p.heroMarks.size,0);
  step(room,R.duration+.1);assert.ok(enemy.hp>=hp);assert.equal(enemy.ccHardRemaining,0);
  const second=player(room,'morgana','blue',3000);assert.ok(executeCast(room,second,'R'));
  const after=enemy.hp;room.handleDisconnect(second.id);step(room,R.duration+.1);
  assert.ok(enemy.hp>=after);assert.equal(enemy.ccHardRemaining,0);
});


test('Morgana shield blocks Q root only while magic shield survives that hit',()=>{
  const room=new GameRoom(),p=player(room,'morgana','blue',3000),enemy=player(room,'morgana','red',3210);
  assert.ok(executeCast(room,p,'E',p.x,p.y,''));
  assert.ok(hasControlShield(p));
  assert.ok(executeCast(room,enemy,'Q',p.x,p.y));updateAbilityRuntime(room,1);
  assert.ok(getMagicShield(p)>0);assert.equal(p.rootRemaining,0);
  enemy.cooldowns.Q=0;
  assert.ok(executeCast(room,enemy,'Q',p.x,p.y));updateAbilityRuntime(room,1);
  assert.ok(!hasControlShield(p));assert.ok(p.rootRemaining>0);
});

test('Morgana W applies 20% slow before first damage tick, refreshes while inside, and expires after exit',()=>{
  const room=new GameRoom(),p=player(room,'morgana','blue',3000);
  const target=player(room,'vayne','red',3500,780);
  const hp=target.hp;
  assert.deepEqual(W.damage,[17.48,24.84,32.2,39.56,46.92]);
  assert.equal(Q.range,611);assert.equal(Q.missileSpeed,504);assert.equal(W.slowPct,.2);
  assert.ok(executeCast(room,p,'W',3270,780));
  step(room,DT);near(target.slowRemaining,0);
  target.x=3270;step(room,DT);
  near(target.slowPct,W.slowPct);assert.ok(target.slowRemaining>0);near(target.hp,hp);
  // Standing inside through multiple refresh intervals cannot lose the slow.
  step(room,W.slowRefreshSeconds*2+.1);assert.ok(target.slowRemaining>0);near(target.slowPct,W.slowPct);
  target.x=3500;step(room,W.slowDuration+DT);
  near(target.slowRemaining,0);near(target.slowPct,0);
  // Re-entry is immediate even when the earlier per-target refresh timer existed.
  target.x=3270;step(room,DT);near(target.slowPct,W.slowPct);assert.ok(target.slowRemaining>0);
  step(room,W.duration+W.slowDuration+.1);near(target.slowRemaining,0);
});

test('Morgana W respects Black Shield and reapplies slow immediately once the shield breaks',()=>{
  const room=new GameRoom(),p=player(room,'morgana','blue',3000),enemy=player(room,'morgana','red',3270);
  assert.ok(executeCast(room,enemy,'E'));
  assert.ok(executeCast(room,p,'W',enemy.x,enemy.y));
  step(room,.55);assert.ok(hasControlShield(enemy));near(enemy.slowRemaining,0);
  const shield=getMagicShield(enemy);assert.ok(shield>0&&shield<E.shield[0]);
  applyDamage(room,p,enemy,200,'magic','skill');
  assert.ok(!hasControlShield(enemy));near(enemy.slowRemaining,0);
  step(room,DT);assert.ok(enemy.slowRemaining>0);near(enemy.slowPct,W.slowPct);
});

test('Morgana W cannot overwrite stronger slow and applies its own slow after stronger effect expires',()=>{
  const room=new GameRoom(),p=player(room,'morgana','blue',3000),enemy=player(room,'vayne','red',3270);
  assert.ok(applyCC(room,enemy,'slow',.8,.6,p.id));
  assert.ok(executeCast(room,p,'W',enemy.x,enemy.y));
  step(room,.4);near(enemy.slowPct,.6);
  step(room,.8);near(enemy.slowPct,W.slowPct);assert.ok(enemy.slowRemaining>0);
});

test('Morgana slower Q leaves a reaction window for a walking hero to dodge sideways',()=>{
 const room=new GameRoom(),p=player(room,'morgana','blue',3000),target=player(room,'vayne','red',3350);
 const hp=target.hp;assert.ok(executeCast(room,p,'Q',3800,780));
 step(room,.27);
 room.handleMessage(target.id,JSON.stringify({type:'move',x:target.x,y:target.y-140}));
 step(room,1);
 near(target.hp,hp);assert.equal(target.rootRemaining,0);
});
