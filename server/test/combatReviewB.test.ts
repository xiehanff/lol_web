import {test} from 'node:test';
import assert from 'node:assert/strict';
import type {WebSocket} from 'ws';
import {GameRoom} from '../src/gameRoom.js';
import {applyCC,applyDamage,applyViWStack,computeStats} from '../src/combat.js';
import {startViQCharge,releaseViQ} from '../src/viCharge.js';
import {executeCast} from '../src/skills.js';
import {castSummoner} from '../src/summonerSpells.js';
import {applyCharm,advanceCharm} from '../src/charm.js';
import {abilitySnapshot} from '../src/heroRuntime.js';
import {spawnMinionWave} from '../src/roomWorld.js';
import {VI_Q,VI_W,WORLD_COMBAT,type ChampionId} from '../src/champions.js';
import {DT,LANE_Y} from '../src/constants.js';
import type {PlayerEntity} from '../src/types.js';
import syndra from '../src/config/syndra.json' with {type:'json'};
import veigar from '../src/config/veigar.json' with {type:'json'};

function player(room:GameRoom,id:ChampionId,team:'blue'|'red',x:number,y=LANE_Y,training=false):PlayerEntity{
 const uid=room.handleConnect({readyState:1,send(){}} as unknown as WebSocket,training);
 room.handleMessage(uid,JSON.stringify({type:'join',username:id,championId:id,team}));
 const p=room.players.get(uid)!;p.x=x;p.y=y;p.level=6;p.ranks={Q:1,W:1,E:1,R:1};computeStats(p,room);p.hp=p.stats.maxHp;p.mp=p.stats.maxMp;
 return p;
}
function step(room:GameRoom,seconds:number){for(let i=0;i<Math.ceil(seconds/DT);i++)room.step(DT);}
const near=(a:number,b:number,epsilon=.01)=>assert.ok(Math.abs(a-b)<epsilon,`${a} != ${b}`);

test('Veigar cage checks a Flash landing rather than the nonexistent blink path',()=>{
 for(const landOnRim of [false,true]){
  const room=new GameRoom(),v=player(room,'veigar','blue',2800),target=player(room,'vayne','red',3000);
  assert.ok(executeCast(room,v,'E',3000,LANE_Y));step(room,.6);
  assert.equal(target.ccHardType,null);
  const dist=landOnRim?veigar.skills.E.params.radius:180;
  assert.ok(castSummoner(room,target,'D',3000+dist,LANE_Y));
  step(room,DT);
  assert.equal(target.ccHardType,landOnRim?'stun':null);
 }
});
test('Veigar cage does not sweep Pantheon, Yi, or Maokai across an unseen transit',()=>{
 for(const hero of ['pantheon','masteryi','maokai'] as const){
  const room=new GameRoom(),v=player(room,'veigar','blue',2800),target=player(room,hero,'red',3000),other=player(room,'ashe','blue',3240);
  assert.ok(executeCast(room,v,'E',3000,LANE_Y));step(room,.6);
  const skill=hero==='pantheon'?'R':hero==='masteryi'?'Q':'W';
  assert.ok(executeCast(room,target,skill,hero==='pantheon'?3420:other.x,LANE_Y,other.id));
  step(room,1.7);
  assert.ok(target.x>3155,hero+' did not leave cage');
  assert.notEqual(target.ccHardType,'stun',hero);assert.equal(v.heroMatchState.veigarStacks??0,0);
 }
});
test('Leona Q skips buildings and refuses to waste a second active empowerment',()=>{
 const room=new GameRoom(),p=player(room,'leona','blue',3000),enemy=player(room,'vayne','red',3070);
 assert.ok(executeCast(room,p,'Q'));const timer=p.heroState.qEmpower,mana=p.mp;
 p.cooldowns.Q=0;assert.equal(executeCast(room,p,'Q'),false);assert.equal(p.mp,mana);assert.equal(p.heroState.qEmpower,timer);
 const tower=room.structures.get('red_turret')!;
 room.firePlayerAutoAttack(p,tower,false);assert.equal(p.heroState.qEmpower,timer);
 room.firePlayerAutoAttack(p,enemy,false);assert.equal(p.heroState.qEmpower,0);assert.equal(enemy.ccHardType,'stun');
});
test('Vi Q shows real remaining hold time; a short silence interrupts before it expires',()=>{
 const room=new GameRoom(),p=player(room,'vi','blue',3000),enemy=player(room,'garen','red',3300);
 p.aaCooldown=2;assert.ok(startViQCharge(room,p,enemy.x,enemy.y));
 const initial=room.buildSkillState(p,'Q');assert.equal(initial.activeDuration,VI_Q.maxChargeTime);
 step(room,.2);const mid=room.buildSkillState(p,'Q');assert.ok(mid.activeTimer!<initial.activeTimer!);assert.equal(mid.activeDuration,initial.activeDuration);
 assert.ok(applyCC(room,p,'silence',.1,0,enemy.id));assert.equal(p.viQCharging,false);assert.equal(p.cooldowns.Q,VI_Q.interruptedCooldown);
 const oldAa=p.aaCooldown;step(room,.2);assert.equal(p.silenceRemaining,0);
 assert.equal(releaseViQ(room,p,enemy.x,enemy.y),false);assert.equal(p.dash,null);assert.ok(oldAa>.5);assert.ok(p.aaCooldown>0);
 assert.equal(room.buildSkillState(p,'Q').activeDuration,undefined);
});
test('Vi W shred updates hero armor immediately, like minion mitigation',()=>{
 const room=new GameRoom(),p=player(room,'vi','blue',3000),enemy=player(room,'vayne','red',3070);
 const armor=enemy.stats.armor,hp=enemy.hp;
 const ratio=VI_W.maxHpRatio[0]+p.stats.bonusAd/VI_W.bonusAdPer1Pct/100;
 for(let i=0;i<VI_W.stackCount;i++)applyViWStack(room,p,enemy);
 near(enemy.stats.armor,armor*(1-VI_W.armorShredPct));
 near(hp-enemy.hp,enemy.stats.maxHp*ratio*100/(100+enemy.stats.armor));
});
test('Xin thrust cannot finish during Ahri charm',()=>{
 const room=new GameRoom(),p=player(room,'xinzhao','blue',3000),enemy=player(room,'ahri','red',3260);
 assert.ok(executeCast(room,p,'W',3400,LANE_Y));const due=p.heroState.wThrustAt;assert.ok(due>room.time);
 const hp=enemy.hp;assert.ok(applyCharm(room,enemy,p,1,.6));step(room,.65);
 assert.equal(p.heroState.wThrustAt,0);assert.ok(enemy.hp>=hp);
});
test('Akali second R gate is real-time rather than skill-haste shortened',()=>{
 const room=new GameRoom(),p=player(room,'akali','blue',3000);
 p.heroState.akaliR=5;p.heroState.akaliRDelay=.6;p.stats.abilityHaste=100;
 const snapshot=room.buildSkillState(p,'R');
 near(snapshot.cd,.6);assert.equal(snapshot.waitingConsume,true);
});
test('Syndra E pushes a sphere at her own feet opposite facing and catches cone edge overlap',()=>{
 const {params:Q}=syndra.skills.Q,{params:E}=syndra.skills.E;
 for(const atFeet of [true,false]){
  const room=new GameRoom(),p=player(room,'syndra','blue',3000);p.facing=Math.PI;
  const distance=atFeet?0:180,angle=(E.coneHalfAngleDeg+3)*Math.PI/180;
  assert.ok(executeCast(room,p,'Q',p.x+distance*Math.cos(angle),p.y+distance*Math.sin(angle)));
  step(room,Q.delay+.05);
  assert.ok(executeCast(room,p,'E',p.x+100,p.y));
  const shot=abilitySnapshot(room,'blue').projectiles.find(v=>v.visual==='syndra_e_sphere');assert.ok(shot);
  if(atFeet)assert.ok(shot.vx>0);
 }
});
test('Lee W rejects an untargetable ally before paying the spell cost',()=>{
 const room=new GameRoom(),p=player(room,'leesin','blue',3000),ally=player(room,'masteryi','blue',3100),enemy=player(room,'vayne','red',3270);
 assert.ok(executeCast(room,ally,'Q',enemy.x,enemy.y,enemy.id));
 const mp=p.mp;assert.equal(executeCast(room,p,'W',ally.x,ally.y,ally.id),false);
 assert.equal(p.mp,mp);assert.equal(p.cooldowns.W,0);assert.equal(p.shields.length,0);assert.equal(p.dash,null);
});
test('Yi rejected distant Q during Meditation cannot queue a post-channel chase',()=>{
 const room=new GameRoom(),p=player(room,'masteryi','blue',3000),enemy=player(room,'vayne','red',3600);
 assert.ok(executeCast(room,p,'W'));assert.equal(executeCast(room,p,'Q',enemy.x,enemy.y,enemy.id),false);
 assert.equal(p.pendingCast,null);assert.equal(p.moveTarget,null);step(room,4.3);
 assert.equal(p.pendingCast,null);assert.equal(p.x,3000);assert.equal(p.cooldowns.Q,0);
});
test('Yi training level downgrade during R leaves finite stats and stops the lost-rank buff',()=>{
 const room=new GameRoom(true),p=player(room,'masteryi','blue',3000,LANE_Y,true);
 room.handleMessage(p.id,JSON.stringify({type:'dev_max_skills'}));
 assert.ok(executeCast(room,p,'R'));room.handleMessage(p.id,JSON.stringify({type:'dev_level',level:3}));
 assert.equal(p.ranks.R,0);assert.ok(Number.isFinite(p.stats.ms));assert.ok(Number.isFinite(p.stats.as));
 step(room,DT);assert.equal(p.heroState.yiR,0);assert.equal(room.buildSkillState(p,'R').active,false);
});
test('successful shorter hard control still credits the assisting hero without changing the longer timer',()=>{
 const room=new GameRoom(),a=player(room,'annie','blue',3000),b=player(room,'lux','blue',2900),killer=player(room,'ashe','blue',3100),enemy=player(room,'vayne','red',3200);
 assert.ok(applyCC(room,enemy,'stun',2,0,a.id));assert.ok(applyCC(room,enemy,'stun',.5,0,b.id));
 assert.equal(enemy.ccHardRemaining,2);applyDamage(room,killer,enemy,99999,'true','skill');assert.equal(a.assists,1);assert.equal(b.assists,1);
});
test('Tryndamere R can prevent death during his own E without canceling its dash',()=>{
 const room=new GameRoom(),p=player(room,'tryndamere','blue',3000),enemy=player(room,'vayne','red',3300);
 assert.ok(executeCast(room,p,'E',3200,LANE_Y));const dash=p.dash;assert.ok(dash);
 assert.ok(executeCast(room,p,'R'));assert.equal(p.dash,dash);applyDamage(room,enemy,p,99999,'true','skill');assert.equal(p.alive,true);
});
test('charmed minions retain the same minimum slow multiplier as ordinary lane movement',()=>{
 const room=new GameRoom(),p=player(room,'ahri','blue',3000);
 spawnMinionWave(room);const m=[...room.minions.values()].find(v=>v.team==='red')!;m.x=3300;m.y=LANE_Y;
 const x=m.x;assert.ok(applyCC(room,m,'slow',1,.99,p.id));assert.ok(applyCharm(room,p,m,1,.5));
 assert.ok(advanceCharm(room,m,.1));near(x-m.x,m.ms*WORLD_COMBAT.minionAi.minSlowMultiplier*.5*.1,.05);
});
