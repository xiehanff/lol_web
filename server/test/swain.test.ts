import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { WebSocket } from 'ws';
import { GameRoom } from '../src/gameRoom.js';
import config from '../src/config/swain.json' with {type:'json'};
import { applyDamage, computeStats } from '../src/combat.js';
import { abilitySnapshot,findZone } from '../src/heroRuntime.js';
import { executeCast } from '../src/skills.js';
import { swainKit } from '../src/swainSkills.js';
import { DT } from '../src/constants.js';
import type { ChampionId } from '../src/champions.js';
import type { PlayerEntity } from '../src/types.js';

const {P,Q,W,E,R}=config.skills;
function player(room:GameRoom,id:ChampionId,team:'blue'|'red',x:number,y=560):PlayerEntity{
  const ws={readyState:1,send(){}} as unknown as WebSocket;
  const pid=room.handleConnect(ws);
  room.handleMessage(pid,JSON.stringify({type:'join',username:id,championId:id,team}));
  const p=room.players.get(pid)!;
  assert.equal(p.championId,id);
  p.level=6;p.ranks={Q:1,W:1,E:1,R:1};
  p.x=x;p.y=y;computeStats(p,room);p.hp=p.stats.maxHp;p.mp=p.stats.maxMp;
  return p;
}
function step(room:GameRoom,duration:number):void{
  for(let i=0;i<Math.ceil(duration/DT);i++)room.step(DT);
}
function souls(p:PlayerEntity):number{return swainKit.passive?.(p)?.stacks??0;}
function approximately(actual:number,expected:number,tolerance=.001):void{
  assert.ok(Math.abs(actual-expected)<=tolerance,actual+' != '+expected);
}

test('Swain Q piercing bolts count target overlap once per bolt, near damage exceeds far damage',()=>{
  const room=new GameRoom(),p=player(room,'swain','blue',3000);
  const near=player(room,'vayne','red',3045),far=player(room,'vayne','red',3230);
  const outside=player(room,'vayne','red',3040,720),ally=player(room,'vayne','blue',3090);
  const n=near.hp,f=far.hp,o=outside.hp,a=ally.hp;
  assert.ok(executeCast(room,p,'Q',3400,560));
  const nDmg=n-near.hp,fDmg=f-far.hp;
  assert.ok(fDmg>0);
  approximately(nDmg/fDmg,1+(Q.params.boltCount-1)*Q.params.extraBoltDamageRatio);
  assert.equal(outside.hp,o);assert.equal(ally.hp,a);assert.equal(souls(p),0);
});

test('Swain W delayed explosion, slow/reveal, one soul per surviving champion and no lethal double award',()=>{
  const room=new GameRoom(),p=player(room,'swain','blue',3000);
  const survive=player(room,'vayne','red',3420),lethal=player(room,'vayne','red',3450);
  const outside=player(room,'vayne','red',3450,760);
  lethal.hp=10;
  p.hp-=200;
  const hp=survive.hp,outsideHp=outside.hp,base=p.stats.maxHp;
  assert.ok(executeCast(room,p,'W',3440,560));
  assert.ok(findZone(room,p,'swain_w')?.reveal);
  step(room,W.params.delay-.3);
  assert.ok(survive.hp>=hp);assert.equal(souls(p),0);
  step(room,.4);
  assert.ok(survive.hp<hp);assert.ok(survive.slowRemaining>0);
  assert.equal(lethal.alive,false);assert.equal(p.kills,1);
  assert.equal(outside.hp,outsideHp);
  assert.equal(p.heroMatchState.swainSkillSouls,1);
  assert.equal(souls(p),2);
  assert.ok(p.stats.maxHp>=base+2*P.params.maxHpPerSoul);
  assert.ok(findZone(room,p,'swain_w_vision')?.reveal);
  const grown=p.stats.maxHp;computeStats(p,room);computeStats(p,room);
  assert.equal(p.stats.maxHp,grown);
});

test('Swain skill souls persist across respawn, remain separate from participation and reset for a new match',()=>{
  const room=new GameRoom(),p=player(room,'swain','blue',3000);
  const enemy=player(room,'vayne','red',3250);
  assert.ok(executeCast(room,p,'W',3250,560));
  step(room,W.params.delay+.2);
  assert.equal(souls(p),1);
  applyDamage(room,p,enemy,100000,'true','aa');
  assert.equal(p.kills,1);assert.equal(souls(p),2);
  const grown=p.stats.maxHp;
  p.alive=false;p.hp=0;p.respawnTimer=0;
  step(room,DT);
  assert.ok(p.alive);assert.equal(souls(p),2);
  assert.equal(p.stats.maxHp,grown);
  room.resetPlayerForMatch(p);
  assert.equal(souls(p),0);assert.equal(p.heroMatchState.swainSkillSouls??0,0);
});


test('Swain gets exactly one soul for an actual assist, and a delayed lethal W during death cannot revive him',()=>{
  const room=new GameRoom(),p=player(room,'swain','blue',3000);
  const ally=player(room,'vayne','blue',3000,600);
  const enemy=player(room,'vayne','red',3150),delayed=player(room,'vayne','red',3450);
  assert.ok(executeCast(room,p,'Q',3150,560)); // assist credit, not a skill soul
  applyDamage(room,ally,enemy,100000,'true','aa');
  assert.equal(p.kills,0);assert.equal(p.assists,1);assert.equal(souls(p),1);
  assert.ok(executeCast(room,p,'W',3450,560));
  delayed.hp=10;
  p.alive=false;p.hp=0;p.respawnTimer=100;
  step(room,W.params.delay+.2);
  assert.equal(p.kills,1);assert.equal(souls(p),2);
  assert.equal(p.heroMatchState.swainSkillSouls??0,0);assert.equal(p.hp,0);assert.equal(p.alive,false);
});

test('Swain E outgoing pierces without root, returning first hit explodes and allows one multi-champion pull',()=>{
  const room=new GameRoom(),p=player(room,'swain','blue',3000);
  const near=player(room,'vayne','red',3130),middle=player(room,'vayne','red',3275),far=player(room,'vayne','red',3335);
  const n=near.hp;
  assert.ok(executeCast(room,p,'E',3400,560));
  step(room,.23);
  assert.ok(near.hp<n);assert.equal(near.rootRemaining,0);
  assert.equal(souls(p),0);
  step(room,.4);
  assert.ok(middle.rootRemaining>0);assert.ok(far.rootRemaining>0);assert.equal(near.rootRemaining,0);
  assert.deepEqual([...p.heroMarks.keys()].sort(),[middle.id,far.id].sort());
  const snapshot=swainKit.skillState?.(p,'E');
  assert.equal(snapshot?.cd,0);assert.equal(snapshot?.waitingConsume,true);
  const mp=p.mp,cd=p.cooldowns.E,mx=middle.x,fx=far.x;
  assert.ok(executeCast(room,p,'E',3000,560));
  assert.equal(p.mp,mp);assert.equal(p.cooldowns.E,cd);
  assert.equal(souls(p),2);assert.equal(p.heroMarks.size,0);
  assert.ok(!executeCast(room,p,'E',3000,560));assert.equal(souls(p),2);
  step(room,E.params.pullDistance/E.params.pullSpeed+.15);
  approximately(mx-middle.x,E.params.pullDistance,.6);
  approximately(fx-far.x,E.params.pullDistance,.6);
});

test('Swain E recast expires and cannot pull a stale mark',()=>{
  const room=new GameRoom(),p=player(room,'swain','blue',3000),enemy=player(room,'vayne','red',3330);
  assert.ok(executeCast(room,p,'E',3400,560));
  step(room,.7);
  assert.ok(enemy.rootRemaining>0);assert.ok(p.heroMarks.has(enemy.id));
  step(room,E.params.rootDuration+.2);
  assert.equal(p.heroMarks.size,0);
  assert.ok(!executeCast(room,p,'E',3400,560));
  assert.equal(souls(p),0);assert.equal(enemy.knockback,null);
});

test('Swain R drains from current position at tick intervals, heals, then recasts exactly once without mana',()=>{
  const room=new GameRoom(),p=player(room,'swain','blue',3000);
  const first=player(room,'vayne','red',3100),second=player(room,'vayne','red',3400);
  p.hp-=250;
  const hp1=first.hp,hp2=second.hp,ownHp=p.hp;
  assert.ok(executeCast(room,p,'R',p.x,p.y));
  assert.ok(!executeCast(room,p,'R',p.x,p.y));
  step(room,R.params.tickSeconds-.12);
  assert.ok(first.hp>=hp1);
  step(room,.2);
  assert.ok(first.hp<hp1);assert.ok(p.hp>ownHp);
  assert.equal(second.hp,hp2);
  room.handleMessage(p.id,JSON.stringify({type:'move',x:3320,y:560}));
  step(room,320/p.stats.ms+.1);
  assert.ok(p.x>3300,'Swain actually moved while ascension remained active');
  const zone=findZone(room,p,'swain_r');
  assert.equal(zone?.x,p.x);assert.ok(second.hp<hp2);
  const afterFirst=first.hp;
  step(room,R.params.recastDelay);
  assert.ok(first.hp>=afterFirst);
  assert.equal(swainKit.skillState?.(p,'R')?.waitingConsume,true);
  const beforeBurst=second.hp,mp=p.mp,cd=p.cooldowns.R;
  assert.ok(executeCast(room,p,'R',p.x,p.y));
  assert.ok(second.hp<beforeBurst);assert.equal(p.mp,mp);assert.equal(p.cooldowns.R,cd);
  assert.equal(findZone(room,p,'swain_r'),undefined);
  assert.ok(!executeCast(room,p,'R',p.x,p.y));assert.equal(souls(p),0);
});

test('Swain R naturally bursts at expiry; death removes the aura without bursting or reviving',()=>{
  const room=new GameRoom(),p=player(room,'swain','blue',3000),enemy=player(room,'vayne','red',3100);
  assert.ok(executeCast(room,p,'R',p.x,p.y));
  step(room,R.params.duration-.15);
  const hp=enemy.hp;
  step(room,.25);
  assert.ok(enemy.hp<hp);assert.equal(findZone(room,p,'swain_r'),undefined);
  p.cooldowns.R=0;p.mp=p.stats.maxMp;
  assert.ok(executeCast(room,p,'R',p.x,p.y));
  step(room,R.params.tickSeconds+.05);
  const beforeDeath=enemy.hp;
  p.alive=false;p.hp=0;p.respawnTimer=100;
  step(room,.12);
  assert.equal(findZone(room,p,'swain_r'),undefined);
  assert.ok(enemy.hp>=beforeDeath);assert.equal(p.hp,0);assert.equal(p.alive,false);
});

import {freeProjectileRay,swainDemonMuzzle} from '../src/projectilePlane.js';
test('Swain R changes only visual AA identity and preserves E authority center independent of demon claw',()=>{
  const room=new GameRoom(),p=player(room,'swain','blue',3000),enemy=player(room,'vayne','red',3200);
  assert.equal(swainKit.onAttack?.(room,p,enemy),undefined);
  assert.ok(executeCast(room,p,'R',p.x,p.y));assert.equal(swainKit.onAttack?.(room,p,enemy)?.visual,'swain_r_aa');
  p.anim='idle';p.animTimer=0;
  assert.ok(executeCast(room,p,'E',enemy.x,enemy.y));
  const shot=abilitySnapshot(room,'blue').projectiles.find(q=>q.visual==='swain_r_e_out')!;
  approximately(shot.x,p.x);approximately(shot.y,p.y);
  const ray=freeProjectileRay(p,'swain_r_e_out',0,200,E.params.range)!;
  approximately(shot.vx,E.params.outSpeed*ray.dx);approximately(shot.vy,E.params.outSpeed*ray.dy);
  step(room,R.params.duration+.1);
  assert.equal(swainKit.onAttack?.(room,p,enemy),undefined);
});


test('Swain R pulse stops immediately if first reflected hit kills the caster',()=>{
 const room=new GameRoom(),p=player(room,'swain','blue',3000);
 const first=player(room,'annie','red',3100),later=player(room,'vayne','red',3200);
 assert.ok(executeCast(room,first,'E',first.x,first.y,first.id));
 assert.ok(executeCast(room,p,'R',p.x,p.y));p.hp=1;
 const before=later.hp;
 step(room,R.params.tickSeconds+.05);
 assert.equal(p.alive,false);
 assert.equal(later.hp,before,'R pulse must not hit a later enemy after first reflection kills source');
 assert.equal(findZone(room,p,'swain_r'),undefined);
});

test('Swain R recast burst stops immediately on reflected death',()=>{
 const room=new GameRoom(),p=player(room,'swain','blue',3000);
 const first=player(room,'annie','red',3100),later=player(room,'vayne','red',3200);
 assert.ok(executeCast(room,p,'R',p.x,p.y));
 step(room,R.params.recastDelay+.05);
 assert.ok(executeCast(room,first,'E',first.x,first.y,first.id));
 p.hp=1;const before=later.hp,slow=later.slowRemaining;
 assert.ok(executeCast(room,p,'R',p.x,p.y));
 assert.equal(p.alive,false);
 assert.equal(later.hp,before,'R burst must stop before later target');
 assert.equal(later.slowRemaining,slow);
});

test('Swain Q/W/E/R charge the reduced mana cost, including every basic-skill rank',()=>{
 for(const key of ['Q','W','E','R'] as const){
  const costs=({Q:[36,40,44,48,52],W:[56,64,72,80,88],E:[40,40,40,40,40],R:[80,80,80]} as const)[key];
  for(let i=0;i<costs.length;i++){
   const room=new GameRoom(),p=player(room,'swain','blue',3000);
   p.level=18;p.ranks[key]=i+1;p.mp=costs[i]-1;
   assert.equal(executeCast(room,p,key,3200,560),false);
   p.mp=costs[i];assert.ok(executeCast(room,p,key,3200,560));assert.equal(p.mp,0);
  }
 }
});

test('Swain R remains active after 9 seconds and expires exactly at 12 seconds',()=>{
 const room=new GameRoom(),p=player(room,'swain','blue',3000);
 assert.equal(R.params.duration,12);
 assert.ok(executeCast(room,p,'R',p.x,p.y));
 step(room,9.1);assert.ok(findZone(room,p,'swain_r'));
 step(room,2.7);assert.ok(findZone(room,p,'swain_r'));
 step(room,.25);assert.equal(findZone(room,p,'swain_r'),undefined);
});
