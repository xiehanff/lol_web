import {test} from 'node:test';
import assert from 'node:assert/strict';
import type {WebSocket} from 'ws';
import {GameRoom} from '../src/gameRoom.js';
import {executeCast} from '../src/skills.js';
import {applyCC,applyDamage,computeStats} from '../src/combat.js';
import {DT,LANE_Y} from '../src/constants.js';
import {abilitySnapshot,updateAbilityRuntime} from '../src/heroRuntime.js';
import {spawnMinionWave,updateProjectiles} from '../src/roomWorld.js';
import {ezrealKit} from '../src/ezrealSkills.js';
import {castBlocksWalking} from '../src/castMobility.js';
import {applyCharm} from '../src/charm.js';
import config from '../src/config/ezreal.json' with {type:'json'};
import {getSkillGeometry,type ChampionId} from '../src/champions.js';
function fixture(){
 const room=new GameRoom();
 const join=(id:ChampionId,team:'blue'|'red',x:number,y=LANE_Y)=>{
  const pid=room.handleConnect({readyState:1,send(){}} as unknown as WebSocket);
  room.handleMessage(pid,JSON.stringify({type:'join',username:id,championId:id,team}));
  const p=room.players.get(pid)!;p.x=x;p.y=y;p.level=6;p.ranks={Q:1,W:1,E:1,R:1};computeStats(p,room);p.hp=p.stats.maxHp;p.mp=p.stats.maxMp;return p;
 };
 const p=join('ezreal','blue',3000),enemy=join('vayne','red',3300);
 const step=(time:number)=>{for(let i=0;i<Math.ceil(time/DT);i++){room.time+=DT;ezrealKit.tick!(room,p,DT);updateAbilityRuntime(room,DT);updateProjectiles(room,DT);}};
 const projectile=()=>abilitySnapshot(room,'blue').projectiles;
 return {room,p,enemy,join,step,projectile};
}
test('Q first collision, cooldown refund on hit, no attack reset; miss earns nothing',()=>{
 const {room,p,enemy,join,step}=fixture(),far=join('vayne','red',3450),hp=enemy.hp,farHp=far.hp;
 p.cooldowns.E=8;p.cooldowns.W=6;p.cooldowns.R=30;p.aaCooldown=.8;
 assert.ok(executeCast(room,p,'Q',3500,LANE_Y));assert.equal(p.aaCooldown,.8);
 step(.8);assert.ok(enemy.hp<hp);assert.equal(far.hp,farHp);
 assert.equal(p.cooldowns.E,7);assert.equal(p.cooldowns.W,5);assert.equal(p.cooldowns.R,29);assert.equal(p.heroState.ezrealStacks,1);
 p.cooldowns.Q=0;assert.ok(executeCast(room,p,'Q',3000,LANE_Y-250));step(1);
 assert.equal(p.cooldowns.E,7);assert.equal(p.heroState.ezrealStacks,1);
});
test('W passes minions, marker consumes only own hit, skill refund bounded by max mana',()=>{
 const {room,p,enemy,join,step}=fixture();spawnMinionWave(room);
 const minion=[...room.minions.values()].find(m=>m.team==='red')!;minion.x=3150;minion.y=LANE_Y;const hp=minion.hp;
 const ally=join('vayne','blue',3020);
 assert.ok(executeCast(room,p,'W',3300,LANE_Y));step(.8);
 assert.equal(minion.hp,hp);assert.ok(p.heroMarks.has(enemy.id));const before=enemy.hp;
 applyDamage(room,ally,enemy,10,'true','aa');assert.ok(p.heroMarks.has(enemy.id));
 minion.y+=300;
 p.mp=150;assert.ok(executeCast(room,p,'Q',3300,LANE_Y));step(.8);
 assert.equal(p.heroMarks.has(enemy.id),false);assert.ok(enemy.hp<before-10);
 assert.equal(p.mp,185);assert.equal(p.heroState.ezrealStacks,2);
});
test('W tags attackable structure and own AA consumes mark exactly once',()=>{
 const {room,p,enemy,step}=fixture();enemy.y+=350;
 const turret=[...room.structures.values()].find(s=>s.team==='red'&&!s.protectedBy.some(id=>room.structures.get(id)?.alive))!;
 p.x=turret.x-240;p.y=turret.y;const hp=turret.hp;
 assert.ok(executeCast(room,p,'W',turret.x,turret.y));step(.7);assert.ok(p.heroMarks.has(turret.id));assert.equal(turret.hp,hp);
 room.firePlayerAutoAttack(p,turret,false);step(.4);assert.ok(turret.hp<hp-p.stats.ad*.4);assert.equal(p.heroMarks.has(turret.id),false);
});
test('E blink prioritizes marked enemy, no attack reset and root prevents blink',()=>{
 const {room,p,enemy,join,step}=fixture();
 assert.ok(executeCast(room,p,'W',3300,LANE_Y));step(.7);assert.ok(p.heroMarks.has(enemy.id));
 const other=join('vayne','red',3200,LANE_Y+80),hp=enemy.hp,otherHp=other.hp;
 p.aaCooldown=.9;assert.ok(executeCast(room,p,'E',3200,LANE_Y));assert.ok(Math.abs(p.x-3200)<1);assert.equal(p.aaCooldown,.9);
 assert.ok(room.projectiles.some(pr=>pr.visual==='ezreal_e'&&pr.targetId===enemy.id));
 step(.5);assert.ok(enemy.hp<hp);assert.equal(other.hp,otherHp);assert.equal(p.heroMarks.has(enemy.id),false);
 p.cooldowns.E=0;applyCC(room,p,'root',1);assert.equal(executeCast(room,p,'E',3400,LANE_Y),false);
});
test('R windup interrupts; locked ray pierces multiple heroes; P caps and expires',()=>{
 const {room,p,enemy,join,step,projectile}=fixture(),second=join('vayne','red',3450);
 assert.ok(executeCast(room,p,'R',3500,LANE_Y));assert.equal(projectile().length,0);
 p.ccHardRemaining=.2;step(.1);p.ccHardRemaining=0;step(1);assert.equal(projectile().length,0);
 p.cooldowns.R=0;assert.ok(executeCast(room,p,'R',3500,LANE_Y));
 const hp=enemy.hp,hp2=second.hp;step(1.5);assert.ok(enemy.hp<hp&&second.hp<hp2);assert.equal(p.heroState.ezrealStacks,2);
 for(let i=0;i<5;i++){p.cooldowns.Q=0;assert.ok(executeCast(room,p,'Q',3500,LANE_Y));step(.75);enemy.hp=enemy.stats.maxHp;}
 assert.equal(p.heroState.ezrealStacks,config.skills.P.params.maxStacks);const as=p.stats.as;step(6.2);assert.equal(p.heroState.ezrealStacks,0);assert.ok(p.stats.as<as);
});
test('already-fired W cannot mark while caster is dead',()=>{
 const {room,p,enemy,step,projectile}=fixture();
 assert.ok(executeCast(room,p,'W',3300,LANE_Y));step(.21);assert.ok(projectile().some(s=>s.visual==='ezreal_w'));
 applyDamage(room,enemy,p,99999,'true','skill');step(.8);assert.equal(p.heroMarks.size,0);
});

test('Q shortened range is shared by the indicator and authoritative collision',()=>{
 assert.equal(getSkillGeometry('ezreal','Q')?.range,535.5);
 for(const [distance,expected] of [[500,true],[590,false]] as const){
  const {room,p,enemy,step}=fixture();enemy.x=p.x+distance;const hp=enemy.hp;
  assert.ok(executeCast(room,p,'Q',enemy.x,enemy.y));step(1);
  assert.equal(enemy.hp<hp,expected);
 }
});


for(const skill of ['Q','W','R'] as const)for(const control of ['stun','silence','knockback','charm'] as const)
test(`${skill} ${control} shorter than a tick cancels cast and restores actual room movement`,()=>{
 const {room,p,enemy,projectile}=fixture();room.nextWaveTime=Infinity;
 assert.ok(executeCast(room,p,skill,enemy.x,enemy.y));assert.ok(castBlocksWalking(p));
 const cost=p.mp,cd=p.cooldowns[skill];
 assert.ok(control==='charm'?applyCharm(room,enemy,p,DT/2,.5):applyCC(room,p,control,DT/2));
 assert.equal(p.heroState.ezrealWindup,0);assert.equal(p.heroState.ezrealSkill,0);
 assert.equal(p.animTimer,0);assert.equal(p.castSkill,undefined);assert.equal(castBlocksWalking(p),false);
 assert.equal(p.mp,cost);assert.equal(p.cooldowns[skill],cd);
 room.step(DT,false);const x=p.x;
 room.handleMessage(p.id,JSON.stringify({type:'move',x:x-180,y:p.y}));
 for(let i=0;i<2;i++)room.step(DT,false);
 assert.ok(p.x<x-1,'new move order must work before original windup ends');
 for(let i=0;i<32;i++)room.step(DT,false);
 assert.equal(projectile().length,0);assert.equal(enemy.hp,enemy.stats.maxHp);
});

test('control immunity does not cancel a windup; death before fire cannot survive respawn',()=>{
 const {room,p,enemy,projectile}=fixture();room.nextWaveTime=Infinity;
 p.shields.push({source:'other',amount:100,remaining:2,magicOnly:true,blocksControl:true});
 assert.ok(executeCast(room,p,'R',enemy.x,enemy.y));
 assert.equal(applyCC(room,p,'silence',.2),false);assert.ok(p.heroState.ezrealWindup>0);
 applyDamage(room,enemy,p,1e6,'true','skill');assert.equal(p.anim,'dead');
 p.respawnTimer=DT;for(let i=0;i<40;i++)room.step(DT,false);
 assert.ok(p.alive);assert.equal(projectile().length,0);assert.equal(p.castSkill,undefined);
});
for(const magicOnly of [false,true])test(`W consumes a valid hit and refunds mana when ${magicOnly?'magic':'ordinary'} shield fully absorbs the burst`,()=>{
 const {room,p,enemy,step}=fixture();
 assert.ok(executeCast(room,p,'W',enemy.x,enemy.y));step(.7);assert.ok(p.heroMarks.has(enemy.id));
 enemy.shields.push({source:'other',amount:1000,remaining:5,magicOnly});
 const hp=enemy.hp;p.mp=150;
 assert.ok(executeCast(room,p,'Q',enemy.x,enemy.y));step(.8);
 assert.equal(p.heroMarks.has(enemy.id),false);assert.equal(p.mp,185);
 assert.ok(enemy.shields[0].amount<1000);if(!magicOnly)assert.equal(enemy.hp,hp);
 assert.equal(room.effects.filter(e=>e.kind==='hero_area'&&e.visual==='ezreal_w_burst').length,1);
});
for(const skill of ['Q','E','R'] as const)test(`W + lethal ${skill} consumes mark and refunds without damaging dead target again`,()=>{
 const {room,p,enemy,step}=fixture();
 enemy.trainingDummy={ownerId:p.id,x:enemy.x,y:enemy.y};
 assert.ok(executeCast(room,p,'W',enemy.x,enemy.y));step(.7);assert.ok(p.heroMarks.has(enemy.id));
 enemy.hp=1;p.mp=200;
 assert.ok(executeCast(room,p,skill,skill==='E'?p.x+150:enemy.x,enemy.y));step(1.2);
 assert.equal(enemy.alive,false);assert.equal(p.heroMarks.has(enemy.id),false);
 assert.equal(p.mp,235);assert.equal(room.effects.filter(e=>e.kind==='hero_area'&&e.visual==='ezreal_w_burst').length,1);
});

for(const skill of ['Q','W','E','R'] as const)test(`${skill} rejects invalid resource, cooldown and rank without cast side effects`,()=>{
 for(const reject of ['mana','cooldown','rank'] as const){
  const {room,p,enemy}=fixture();
  if(reject==='mana')p.mp=0;
  if(reject==='cooldown')p.cooldowns[skill]=10;
  if(reject==='rank')p.ranks[skill]=0;
  const before={mp:p.mp,cd:p.cooldowns[skill],anim:p.anim,cast:p.castSkill,x:p.x,y:p.y};
  assert.equal(executeCast(room,p,skill,enemy.x,enemy.y),false);
  assert.deepEqual({mp:p.mp,cd:p.cooldowns[skill],anim:p.anim,cast:p.castSkill,x:p.x,y:p.y},before);
  assert.ok(!p.heroState.ezrealWindup);
 }
});
for(const skill of ['Q','W','R'] as const)for(const phase of ['middle','last-tick'] as const)test(`${skill} ${phase} silence interrupts without delayed hit or cast lock`,()=>{
 const {room,p,enemy,projectile}=fixture();room.nextWaveTime=Infinity;
 assert.ok(executeCast(room,p,skill,enemy.x,enemy.y));
 const ticks=Math.ceil(config.skills[skill].params.castSeconds/DT-1e-8);
 for(let i=0;i<(phase==='middle'?Math.floor(ticks/2):ticks-1);i++)room.step(DT,false);
 assert.ok(p.heroState.ezrealWindup>0);
 assert.ok(applyCC(room,p,'silence',DT/2));
 assert.equal(castBlocksWalking(p),false);assert.equal(p.castSkill,undefined);
 for(let i=0;i<40;i++)room.step(DT,false);
 assert.equal(projectile().length,0);assert.equal(enemy.hp,enemy.stats.maxHp);
});
test('E is immediate displacement with only configured recovery, then real movement resumes',()=>{
 const {room,p,enemy}=fixture();room.nextWaveTime=Infinity;
 assert.ok(executeCast(room,p,'E',p.x-150,p.y));assert.equal(p.animTimer,config.skills.E.params.castSeconds);
 const x=p.x;room.handleMessage(p.id,JSON.stringify({type:'move',x:x-200,y:p.y}));
 room.step(DT,false);assert.equal(p.x,x);
 for(let i=0;i<6;i++)room.step(DT,false);
 assert.ok(p.x<x-1);assert.equal(castBlocksWalking(p),false);
});

test('expired W mark cannot detonate or refund on a later skill hit',()=>{
 const {room,p,enemy,step}=fixture();
 assert.ok(executeCast(room,p,'W',enemy.x,enemy.y));step(.7);assert.ok(p.heroMarks.has(enemy.id));
 step(config.skills.W.params.duration+.2);assert.equal(p.heroMarks.has(enemy.id),false);
 p.mp=150;assert.ok(executeCast(room,p,'Q',enemy.x,enemy.y));step(.8);
 assert.equal(p.mp,150-config.skills.Q.params.mana[0]);
 assert.equal(room.effects.some(e=>e.kind==='hero_area'&&e.visual==='ezreal_w_burst'),false);
});
test('lethal AA consumes W once without granting the skill-only refund',()=>{
 const {room,p,enemy,step}=fixture();enemy.trainingDummy={ownerId:p.id,x:enemy.x,y:enemy.y};
 assert.ok(executeCast(room,p,'W',enemy.x,enemy.y));step(.7);assert.ok(p.heroMarks.has(enemy.id));
 enemy.hp=1;p.mp=150;room.firePlayerAutoAttack(p,enemy,false);step(.8);
 assert.equal(enemy.alive,false);assert.equal(p.mp,150);assert.equal(p.heroMarks.has(enemy.id),false);
 assert.equal(room.effects.filter(e=>e.kind==='hero_area'&&e.visual==='ezreal_w_burst').length,1);
});
