import {test} from 'node:test';
import assert from 'node:assert/strict';
import type {WebSocket} from 'ws';
import {GameRoom} from '../src/gameRoom.js';
import {applyCC,applyDamage,computeStats,hasMalphiteShield} from '../src/combat.js';
import {applyCharm,updateAbilityRuntime} from '../src/heroRuntime.js';
import {updateProjectiles} from '../src/roomWorld.js';
import {executeCast,getSkillMaxCd,startViQCharge,releaseViQ,startKnockback,updatePlayerDash} from '../src/skills.js';
import {VI_E,VI_Q,VI_P,MALPHITE_P,type ChampionId} from '../src/champions.js';
import {cooldownRate} from '../src/growthStats.js';
import {DT,LANE_Y} from '../src/constants.js';
const near=(a:number,b:number,epsilon=1e-5)=>assert.ok(Math.abs(a-b)<epsilon,`${a} != ${b}`);
function player(room:GameRoom,championId:ChampionId,team:'blue'|'red',x=3000){
  const ws={readyState:1,send(){}} as unknown as WebSocket,id=room.handleConnect(ws);
  room.handleMessage(id,JSON.stringify({type:'join',username:id,championId,team}));
  const p=room.players.get(id)!;assert.equal(p.championId,championId);
  p.x=x;p.y=LANE_Y;p.level=3;p.ranks={Q:1,W:1,E:1,R:1};computeStats(p,room);p.hp=p.stats.maxHp;p.mp=p.stats.maxMp;
  room.minions.clear();return p;
}
function kill(room:GameRoom,killer:ReturnType<typeof player>,p:ReturnType<typeof player>){applyDamage(room,killer,p,100000,'true','skill');assert.equal(p.alive,false);}
function respawn(room:GameRoom,p:ReturnType<typeof player>){
  const start=room.time;for(let i=0;i<1000&&!p.alive;i++)room.step(DT);assert.equal(p.alive,true);return room.time-start;
}

test('Vayne death expires paid Q, starts its cooldown with active R modifier, advances all durable cooldowns and clears legacy buffs',()=>{
  const room=new GameRoom(),p=player(room,'vayne','blue'),enemy=player(room,'vi','red',3170);
  p.kills=4;p.cs=16;p.cannonCs=2;computeStats(p,room);
  assert.ok(executeCast(room,p,'R'));assert.ok(executeCast(room,p,'Q',p.x+100,p.y));
  assert.equal(p.vayneQWaitingCd,true);const qCd=getSkillMaxCd(p,'Q'),rCd=p.cooldowns.R,rate=cooldownRate(p);
  p.summonerCooldowns.D=120;p.aaWindup=.1;p.aaWindupTargetId=enemy.id;p.aaEmpoweredSnapshot=true;
  p.vayneWCurrentTargetId=enemy.id;p.vayneWStacksOnTarget=1;enemy.vayneWStacksBy.set(p.id,1);
  kill(room,enemy,p);
  near(p.cooldowns.Q,qCd);assert.equal(p.vayneQWaitingCd,false);assert.equal(p.vayneQEmpowered,false);
  assert.equal(p.vayneRRemaining,0);assert.equal(p.vayneRMaxDuration,0);assert.equal(p.aaWindup,0);assert.equal(p.aaWindupTargetId,null);
  assert.equal(p.dash,null);assert.equal(p.castSkill,undefined);assert.equal(p.animTimer,0);assert.equal(enemy.vayneWStacksBy.has(p.id),false);assert.equal(p.vayneWCurrentTargetId,null);
  const elapsed=respawn(room,p);
  near(p.cooldowns.Q,Math.max(0,qCd-elapsed*rate));near(p.cooldowns.R,rCd-elapsed*rate);
  near(p.summonerCooldowns.D,120-elapsed);assert.equal(p.vayneQEmpowered,false);assert.equal(p.vayneRRemaining,0);
  assert.equal(p.kills,4);assert.equal(p.cs,16);assert.equal(p.cannonCs,2);
  // Second death without an empowered Q cannot restart the cooldown.
  const before=p.cooldowns.R;kill(room,enemy,p);const elapsed2=respawn(room,p);near(p.cooldowns.R,before-elapsed2*rate);assert.equal(p.deaths,2);
});

test('Malphite death discards W and counts shield recharge/time independently of W cooldown',()=>{
  const room=new GameRoom(),p=player(room,'malphite','blue'),enemy=player(room,'vi','red',3170);
  assert.ok(executeCast(room,p,'W'));const w=p.cooldowns.W,rate=cooldownRate(p);
  kill(room,enemy,p);const shieldTimer=MALPHITE_P.getRechargeTime(p.level);
  assert.equal(p.malphiteWActiveTimer,0);assert.equal(p.malphiteWFirstHitReady,false);assert.equal(hasMalphiteShield(p),false);
  near(p.malphitePassiveTimer,shieldTimer);
  const elapsed=respawn(room,p);
  near(p.cooldowns.W,Math.max(0,w-elapsed*rate));near(p.malphitePassiveTimer,Math.max(0,shieldTimer-elapsed));
  assert.equal(hasMalphiteShield(p),shieldTimer<=elapsed+1e-6);
  for(let i=0;i<600&&!hasMalphiteShield(p);i++)room.step(DT);
  assert.equal(hasMalphiteShield(p),true);
});

test('Vi E unconsumed empowerment is lost on death but spent charges recharge; second death cannot refill charges for free',()=>{
  const room=new GameRoom(),p=player(room,'vi','blue'),enemy=player(room,'garen','red',3060);
  assert.ok(executeCast(room,p,'E'));room.firePlayerAutoAttack(p,enemy,false);
  for(let i=0;i<Math.ceil(VI_E.castDelay/DT)+1;i++)room.step(DT);
  assert.ok(executeCast(room,p,'E'));assert.equal(p.viECharges,0);assert.equal(p.viEEmpowered,true);
  p.viPassiveCd=VI_P.getCd(p.level);p.viWAsBuffTimer=4;p.viWAsBuffPct=.6;
  const recharge=p.viERechargeTimer,passive=p.viPassiveCd,rate=cooldownRate(p);
  kill(room,enemy,p);assert.equal(p.viEEmpowered,false);assert.equal(p.viEEmpowerTimer,0);assert.equal(p.viECastDelay,0);
  assert.equal(p.viWAsBuffTimer,0);assert.equal(p.viWAsBuffPct,0);assert.equal(p.viECharges,0);
  const elapsed=respawn(room,p),spent=elapsed*rate;
  const expectedCharges=Math.min(VI_E.maxCharges,spent>=recharge?1+Math.floor((spent-recharge)/VI_E.rechargeCd[0]):0);
  assert.equal(p.viECharges,expectedCharges);near(p.viPassiveCd,Math.max(0,passive-elapsed));
  assert.equal(p.viEEmpowered,false);
  const before=p.viECharges,remaining=p.viERechargeTimer;
  kill(room,enemy,p);assert.equal(p.viECharges,before);near(p.viERechargeTimer,remaining);
  respawn(room,p);assert.ok(p.viECharges>=before&&p.viECharges<=VI_E.maxCharges);assert.equal(p.viEEmpowered,false);
});

test('Vi Q death during charge starts interruption CD; ordinary hard CC cancels a released dash without contact',()=>{
  for(const type of ['death-charge','stun','knockup','root','charm','knockback-only'] as const){
    const room=new GameRoom(),p=player(room,'vi','blue'),enemy=player(room,'garen','red',3190);
    assert.ok(startViQCharge(room,p,enemy.x,enemy.y));p.viQChargeElapsed=VI_Q.maxPowerTime;
    if(type==='death-charge'){kill(room,enemy,p);near(p.cooldowns.Q,VI_Q.interruptedCooldown);assert.equal(p.viQCharging,false);continue;}
    assert.ok(releaseViQ(room,p,enemy.x,enemy.y));const cd=p.cooldowns.Q,hp=enemy.hp,x=p.x;
    if(type==='charm')assert.ok(applyCharm(room,enemy,p,1,.5));
    else if(type==='knockback-only')startKnockback(room,p,enemy.x,enemy.y,30,false,0,enemy.id);
    else assert.ok(applyCC(room,p,type,1,0,enemy.id));
    assert.equal(p.dash,null);near(p.cooldowns.Q,cd);
    updatePlayerDash(room,p,DT);near(p.x,x);near(enemy.hp,hp);
    if(type==='stun'||type==='knockup'||type==='root'){
      for(let i=0;i<10;i++)room.step(DT);near(enemy.hp,hp);near(p.x,x);
    }
  }
});

test('Defensive dash update rejects stale CC, but Vi and Malphite unstoppable R are unaffected by hard controls',()=>{
  const room=new GameRoom(),p=player(room,'vi','blue'),enemy=player(room,'garen','red',3190);
  assert.ok(startViQCharge(room,p,enemy.x,enemy.y));p.viQChargeElapsed=VI_Q.maxPowerTime;assert.ok(releaseViQ(room,p,enemy.x,enemy.y));
  const x=p.x;p.ccHardRemaining=.001;updatePlayerDash(room,p,DT);assert.equal(p.dash,null);near(p.x,x);
  for(const champion of ['vi','malphite'] as const){
    const r=new GameRoom(),caster=player(r,champion,'blue'),target=player(r,'garen','red',3190);
    assert.ok(executeCast(r,caster,'R',target.x,target.y,target.id));assert.equal(caster.unstoppable,true);
    const dash=caster.dash;assert.equal(applyCC(r,caster,'stun',1,0,target.id),false);assert.equal(caster.dash,dash);
    for(let i=0;i<100&&caster.dash;i++)updatePlayerDash(r,caster,DT);
    assert.equal(caster.dash,null);assert.equal(caster.unstoppable,false);assert.ok(target.hp<target.stats.maxHp);
  }
});

test('Death clears life state immediately while preserving Veigar/Swain/Syndra permanent stacks across respawn',()=>{
  for(const [champion,key] of [['veigar','veigarStacks'],['swain','swainSkillSouls'],['syndra','syndraStacks']] as const){
    const room=new GameRoom(),p=player(room,champion,'blue'),enemy=player(room,'garen','red',3190);
    p.heroMatchState[key]=25;p.heroState.temp=1;p.heroMarks.set(enemy.id,999);p.heroTarget=enemy.id;
    const oldLife=p.heroState,matchState=p.heroMatchState;
    kill(room,enemy,p);
    assert.notEqual(p.heroState,oldLife);assert.equal(p.heroState.temp,undefined);assert.equal(p.heroMarks.size,0);assert.equal(p.heroTarget,undefined);
    assert.equal(p.heroMatchState,matchState);assert.equal(p.heroMatchState[key],25);
    respawn(room,p);assert.equal(p.heroMatchState[key],25);assert.equal(p.heroState.temp,undefined);
  }
});

test('Already flying Vayne AA and Malphite Q hit after actual respawn but cannot restore old-life self buffs/stacks',()=>{
  for(const champion of ['vayne','malphite'] as const){
    const room=new GameRoom(),p=player(room,champion,'blue'),target=player(room,'garen','red',3270);
    const hp=target.hp;
    if(champion==='vayne')room.firePlayerAutoAttack(p,target,false);
    else assert.ok(executeCast(room,p,'Q',target.x,target.y,target.id));
    assert.equal(room.projectiles.length,1);const oldLife=p.heroState;
    kill(room,target,p);assert.notEqual(p.heroState,oldLife);
    // Force only the corpse timer down, still run an actual server respawn tick.
    p.respawnTimer=DT;room.step(DT);assert.equal(p.alive,true);assert.ok(room.projectiles.length>0);
    updateProjectiles(room,1);assert.ok(target.hp<hp);
    if(champion==='vayne'){assert.equal(p.vayneWStacksOnTarget,0);assert.equal(target.vayneWStacksBy.has(p.id),false);}
    else{assert.ok(target.slowRemaining>0);assert.equal(p.hasteRemaining,0);assert.equal(p.hastePct,0);}
  }
});

test('Old-life skillshots keep damage and target slows/root but cannot create new-life marks',()=>{
  for(const champion of ['ashe','lux','lucian'] as const){
    const room=new GameRoom(),p=player(room,champion,'blue'),target=player(room,'garen','red',3300);
    const hp=target.hp;assert.ok(executeCast(room,p,champion==='lux'?'Q':'W',target.x,target.y,target.id));
    kill(room,target,p);p.respawnTimer=DT;room.step(DT);assert.equal(p.alive,true);
    updateAbilityRuntime(room,1);assert.ok(target.hp<hp);assert.equal(p.heroMarks.size,0);
    if(champion==='ashe')assert.ok(target.slowRemaining>0);
    if(champion==='lux')assert.ok(target.rootRemaining>0);
  }
});

test('Blitz and Maokai passive cooldowns survive death and age without retaining their temporary effects',()=>{
  for(const champion of ['blitzcrank','maokai'] as const){
    const room=new GameRoom(),p=player(room,champion,'blue'),enemy=player(room,'garen','red',3060);
    const key=champion==='blitzcrank'?'barrierCd':'sapCooldown';
    p.hp=20;
    if(champion==='blitzcrank'){applyDamage(room,enemy,p,30,'true','skill');assert.equal(p.alive,true);}
    else room.firePlayerAutoAttack(p,enemy,false);
    const cd=p.heroState[key];assert.ok(cd>0);
    kill(room,enemy,p);near(p.heroState[key],cd);assert.equal(p.shields.length,0);
    if(champion==='blitzcrank')assert.equal(p.heroState.barrier??0,0);
    p.respawnTimer=DT;room.step(DT);assert.equal(p.alive,true);near(p.heroState[key],Math.max(0,cd-DT));
  }
});

test('A same-tick lethal hit cannot reattach knockback to the newly dead life',()=>{
  const room=new GameRoom(),p=player(room,'vi','blue'),target=player(room,'garen','red',3080);
  target.hp=1;assert.ok(startViQCharge(room,p,target.x,target.y));p.viQChargeElapsed=VI_Q.maxPowerTime;assert.ok(releaseViQ(room,p,target.x,target.y));
  for(let i=0;i<100&&p.dash;i++)updatePlayerDash(room,p,DT);
  assert.equal(target.alive,false);assert.equal(target.knockback,null);
  target.respawnTimer=DT;room.step(DT);assert.equal(target.alive,true);assert.equal(target.knockback,null);
});
