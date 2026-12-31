import {test} from 'node:test';
import assert from 'node:assert/strict';
import type {WebSocket} from 'ws';
import {GameRoom} from '../src/gameRoom.js';
import {executeCast} from '../src/skills.js';
import {applyDamage,applyCC,computeStats} from '../src/combat.js';
import {DT,BRIDGE_TOP,BRIDGE_BOTTOM} from '../src/constants.js';
import {projectileEnds} from '../src/projectileTimeline.js';
import {abilitySnapshot,updateAbilityRuntime} from '../src/heroRuntime.js';
import config from '../src/config/janna.json' with {type:'json'};
import {tailwindBonus} from '../src/tailwindBonus.js';
import type {ChampionId} from '../src/champions.js';
function fixture(){
 const room=new GameRoom();
 const join=(hero:ChampionId,team:'blue'|'red',x:number,y=550)=>{
  const id=room.handleConnect({readyState:1,send(){}} as unknown as WebSocket);
  room.handleMessage(id,JSON.stringify({type:'join',username:hero,championId:hero,team}));
  const p=room.players.get(id)!;p.x=x;p.y=y;p.level=6;p.ranks={Q:1,W:1,E:1,R:1};computeStats(p,room);p.hp=p.stats.maxHp;p.mp=1000;return p;
 };
 const p=join('janna','blue',2800),ally=join('vayne','blue',2700),enemy=join('vayne','red',3100);
 const time=(s:number)=>{for(let i=0;i<Math.ceil(s/DT);i++)room.step(DT);};
 const runtime=(s:number)=>{for(let i=0;i<Math.ceil(s/DT);i++)updateAbilityRuntime(room,DT);};
 const shots=()=>abilitySnapshot(room,'blue').projectiles.filter(s=>s.visual==='janna_q');
 const zones=()=>abilitySnapshot(room,'blue').zones;
 return {room,p,ally,enemy,time,runtime,shots,zones,join};
}
test('Tailwind only allies approaching one another; no stacking',()=>{
 const {room,p,ally,enemy,join}=fixture();
 ally.moveTarget={x:3000,y:550};p.moveTarget={x:2600,y:550};enemy.moveTarget={x:2800,y:550};
 assert.equal(tailwindBonus(ally,room),.06);assert.equal(tailwindBonus(p,room),.06);assert.equal(tailwindBonus(enemy,room),0);
 join('janna','blue',2920);assert.equal(tailwindBonus(ally,room),.06);
 ally.moveTarget={x:2500,y:550};assert.equal(tailwindBonus(ally,room),0);
});
test('Q fixed origin/direction, free recast, no duplicate charge, piercing knockup',()=>{
 const {room,p,enemy,join,runtime,shots,zones}=fixture();
 enemy.x=3000;const second=join('vayne','red',3090);
 const mp=p.mp;assert.ok(executeCast(room,p,'Q',3300,550));
 assert.equal(shots().length,0);assert.equal(zones().filter(z=>z.visual==='janna_q_charge').length,1);
 const min=room.buildSkillState(p,'Q').geometry?.range;runtime(.2);assert.ok(room.buildSkillState(p,'Q').geometry!.range>min!);p.x+=30;p.y+=60;const chargedMp=p.mp;
 assert.ok(executeCast(room,p,'Q',2600,750));assert.equal(p.mp,chargedMp);assert.equal(mp-p.mp,config.skills.Q.params.mana[0]);
 assert.equal(shots()[0].x,2800);assert.equal(shots()[0].y,550);assert.ok(shots()[0].vx>0);
 assert.equal(executeCast(room,p,'Q',3300,550),false);
 runtime(.55);assert.equal(enemy.ccHardType,'knockup');assert.equal(second.ccHardType,'knockup');
});
test('Q auto-releases at full range and cancels on death',()=>{
 const {room,p,enemy,runtime,shots,zones}=fixture();enemy.x=3350;
 assert.ok(executeCast(room,p,'Q',3400,550));runtime(2.55);assert.equal(shots().length,1);
 assert.equal(zones().some(z=>z.visual==='janna_q_charge'),false);runtime(.75);assert.equal(enemy.ccHardType,'knockup');
 p.cooldowns.Q=0;assert.ok(executeCast(room,p,'Q',3400,550));applyDamage(room,enemy,p,99999,'true','skill');runtime(3);
 assert.equal(shots().length,0);assert.equal(zones().some(z=>z.visual==='janna_q_charge'),false);
});
test('W passive speed only while ready, active targeted slow',()=>{
 const {room,p,enemy,time}=fixture();computeStats(p,room);const speed=p.stats.ms,hp=enemy.hp;
 assert.ok(executeCast(room,p,'W',enemy.x,enemy.y,enemy.id));computeStats(p,room);assert.ok(p.stats.ms<speed);
 time(.4);assert.ok(enemy.hp<hp);assert.ok(enemy.slowRemaining>0);
});
test('E allied shield adds AD only while active, rejects enemy and distant ally',()=>{
 const {room,p,ally,enemy}=fixture();const base=ally.stats.ad;
 assert.equal(executeCast(room,p,'E',enemy.x,enemy.y,enemy.id),false);
 ally.x=2200;assert.equal(executeCast(room,p,'E',ally.x,ally.y,ally.id),false);
 ally.x=2700;assert.ok(executeCast(room,p,'E',ally.x,ally.y,ally.id));
 assert.equal(ally.stats.ad,base+config.skills.E.params.bonusAd[0]);
 applyDamage(room,enemy,ally,1000,'true','skill');assert.equal(ally.stats.ad,base);
 p.cooldowns.E=0;assert.ok(executeCast(room,p,'E',p.x,p.y));assert.ok(p.shields.some(s=>s.attackBonus));
});
test('R knocks enemies away, heals allied units only; move cancels subsequent ticks',()=>{
 const {room,p,ally,enemy,runtime,zones}=fixture();
 ally.hp-=400;p.hp-=400;enemy.hp-=200;const enemyHp=enemy.hp,allyHp=ally.hp;
 assert.ok(executeCast(room,p,'R'));assert.ok(enemy.knockback);assert.equal(p.moveTarget,null);
 runtime(.55);assert.ok(ally.hp>allyHp);assert.equal(enemy.hp,enemyHp);
 const healed=ally.hp;room.handleMessage(p.id,JSON.stringify({type:'move',x:p.x-120,y:p.y}));
 runtime(1);assert.equal(ally.hp,healed);assert.equal(zones().some(z=>z.visual==='janna_r'),false);
});
test('R full channel heals six pulses; control interrupts before next pulse',()=>{
 const {room,p,ally,enemy,runtime}=fixture();ally.hp-=500;const hp=ally.hp;
 assert.ok(executeCast(room,p,'R'));runtime(3.1);
 assert.ok(Math.abs(ally.hp-hp-6*config.skills.R.params.healPerTick[0]*(1+p.stats.skillAmpPct))<.01);
 p.cooldowns.R=0;ally.hp-=500;const before=ally.hp;
 assert.ok(executeCast(room,p,'R'));applyCC(room,p,'stun',1,0,enemy.id);runtime(.6);assert.equal(ally.hp,before);
});
test('Q protocol duplicate charge cannot prematurely release',()=>{
 const {room,p,zones,shots}=fixture();const msg={type:'cast',skill:'Q',castPhase:'janna_q_charge',targetX:3300,targetY:550};
 room.handleMessage(p.id,JSON.stringify(msg));room.handleMessage(p.id,JSON.stringify(msg));
 assert.equal(zones().filter(z=>z.visual==='janna_q_charge').length,1);assert.equal(shots().length,0);
 room.handleMessage(p.id,JSON.stringify({...msg,castPhase:'janna_q_release'}));assert.equal(shots().length,1);
});

test('AA produces an ordinary wind projectile without a hidden attack reset',()=>{
 const {room,p,enemy,time}=fixture();enemy.x=p.x+200;p.aaCooldown=.4;
 room.handleMessage(p.id,JSON.stringify({type:'attack',targetId:enemy.id}));
 const hp=enemy.hp;time(.2);assert.equal(enemy.hp,hp);
 time(.6);assert.ok(enemy.hp<hp);
});

test('support shield attack bonus and effective monsoon heals grant participation credit',()=>{
 const {room,p,ally,enemy,runtime}=fixture();
 assert.ok(executeCast(room,p,'E',ally.x,ally.y,ally.id));
 applyDamage(room,ally,enemy,20,'physical','aa');
 assert.ok(enemy.recentAssistants.has(p.id));
 enemy.recentAssistants.clear();ally.hp-=300;
 assert.ok(executeCast(room,p,'R'));runtime(.55);
 assert.ok(enemy.recentAssistants.has(p.id));
});

for(const offset of [0,10])test('R cancel/recast before runtime tick keeps exactly one current channel, offset '+offset,()=>{
 const {room,p,ally,runtime,zones}=fixture();
 ally.hp-=500;const before=ally.hp;
 assert.ok(executeCast(room,p,'R'));
 room.handleMessage(p.id,JSON.stringify({type:'move',x:p.x-120,y:p.y}));
 p.cooldowns.R=0;p.x+=offset;
 assert.ok(executeCast(room,p,'R'));
 assert.equal(zones().filter(z=>z.visual==='janna_r').length,1);
 runtime(.55);
 assert.ok(Math.abs(ally.hp-before-config.skills.R.params.healPerTick[0]*(1+p.stats.skillAmpPct))<.01);
 assert.ok(p.heroState.jannaR>0);
 assert.equal(zones().filter(z=>z.visual==='janna_r').length,1);
});

test('Q at wall clips to the actual bridge edge rather than disappearing at origin',()=>{
 for(const [wall,sign] of [[BRIDGE_TOP,-1],[BRIDGE_BOTTOM,1]] as const){
  const {room,p,runtime}=fixture();p.x=2800;p.y=wall-sign*22;
  assert.ok(executeCast(room,p,'Q',p.x+100,p.y+sign*100));
  assert.ok(executeCast(room,p,'Q',p.x+100,p.y+sign*100));
  runtime(.2);
  const end=projectileEnds(room).find(s=>s.visual==='janna_q');
  assert.ok(end);assert.ok(Math.abs(end.y-wall)<1e-6);assert.ok(Math.abs(end.x-2822)<1e-6);
 }
});
