import {test} from 'node:test';
import assert from 'node:assert/strict';
import type {WebSocket} from 'ws';
import {GameRoom} from '../src/gameRoom.js';
import {DT} from '../src/constants.js';
import {spawnMinionWave} from '../src/roomWorld.js';
import {executeCast} from '../src/skills.js';
import {resetHeroState} from '../src/heroKits.js';
import {applyDamage,computeStats} from '../src/combat.js';
import type {ChampionId} from '../src/champions.js';
import config from '../src/config/veigar.json' with {type:'json'};
function player(room:GameRoom,champ:ChampionId,team:'blue'|'red',x:number,y=550){
 const id=room.handleConnect({readyState:1,send(){}} as unknown as WebSocket);
 room.handleMessage(id,JSON.stringify({type:'join',username:champ,championId:champ,team}));
 const p=room.players.get(id)!;p.x=x;p.y=y;p.level=6;p.ranks={Q:1,W:1,E:1,R:1};p.mp=1000;return p;
}
const step=(room:GameRoom,time:number)=>{for(let i=0;i<Math.ceil(time/DT);i++)room.step(DT);};
test('Veigar Q pierces at most two, champion stacks persist and increase skill damage',()=>{
 const room=new GameRoom(),p=player(room,'veigar','blue',2800),a=player(room,'vayne','red',2910),b=player(room,'vi','red',3010),c=player(room,'ashe','red',3110);
 computeStats(p,room);const amp=p.stats.skillAmpPct;const hp=[a.hp,b.hp,c.hp];
 assert.ok(executeCast(room,p,'Q',3250,550));step(room,.55);
 assert.ok(a.hp<hp[0]);assert.ok(b.hp<hp[1]);assert.ok(c.hp>=hp[2]);
 assert.equal(p.heroMatchState.veigarStacks,2);
 resetHeroState(p);computeStats(p,room);
 assert.ok(Math.abs(p.stats.skillAmpPct-amp-2*config.skills.P.params.skillAmpPerStack)<1e-8);
});
test('Veigar W hits only at delayed impact',()=>{
 const room=new GameRoom(),p=player(room,'veigar','blue',2800),a=player(room,'vayne','red',3020),b=player(room,'vi','red',3040);
 const hpA=a.hp,hpB=b.hp;assert.ok(executeCast(room,p,'W',3020,550));step(room,.4);
 assert.ok(a.hp>=hpA);b.x=3250;step(room,.6);
 assert.ok(a.hp<hpA);assert.ok(b.hp>=hpB);assert.equal(p.heroMatchState.veigarStacks,1);
});
test('Veigar E center is safe, swept crossing stuns once, prior warning does not',()=>{
 const room=new GameRoom(),p=player(room,'veigar','blue',2800),inside=player(room,'vayne','red',3000),outside=player(room,'vi','red',3220);
 assert.ok(executeCast(room,p,'E',3000,550));step(room,.3);
 assert.equal(inside.ccHardType,null);assert.equal(outside.ccHardType,null);
 step(room,.3);assert.equal(inside.ccHardType,null);assert.equal(outside.ccHardType,null);
 outside.x=3000;step(room,DT);assert.equal(outside.ccHardType,'stun');assert.equal(p.heroMatchState.veigarStacks,1);
 outside.ccHardType=null;outside.ccHardRemaining=0;outside.x=3220;step(room,DT);
 assert.equal(outside.ccHardType,null);assert.equal(p.heroMatchState.veigarStacks,1);
});
test('Veigar R raw projectile damage scales by missing health and clamps at threshold',()=>{
 const room=new GameRoom(),p=player(room,'veigar','blue',2800),target=player(room,'vayne','red',3000);
 target.hp=target.stats.maxHp;
 assert.ok(executeCast(room,p,'R',target.x,target.y,target.id));
 const full=room.projectiles.at(-1)!.damage;p.cooldowns.R=0;target.hp=target.stats.maxHp*.05;
 assert.ok(executeCast(room,p,'R',target.x,target.y,target.id));
 assert.equal(room.projectiles.at(-1)!.damage,full*(1+config.skills.R.params.maxBonusPct));
});

test('Veigar Q ordinary last-hit gains a permanent stack, ordinary attacks do not',()=>{
 const room=new GameRoom(),p=player(room,'veigar','blue',2800);
 spawnMinionWave(room);
 const target=[...room.minions.values()].find(m=>m.team==='red')!;
 room.minions.clear();room.minions.set(target.id,target);target.x=2900;target.y=550;target.hp=1;target.ms=0;
 assert.ok(executeCast(room,p,'Q',3100,550));step(room,.3);
 assert.equal(target.alive,false);assert.equal(p.heroMatchState.veigarStacks,1);assert.equal(p.cs,1);
 spawnMinionWave(room);const aaTarget=[...room.minions.values()].find(m=>m.team==='red')!;aaTarget.hp=1;
 applyDamage(room,p,aaTarget,100,'physical','aa');assert.equal(p.cs,2);assert.equal(p.heroMatchState.veigarStacks,1);
});

test('Veigar permanent passive grows at 0.5 percentage points per stack, remains uncapped and survives reset',()=>{
 const room=new GameRoom(),p=player(room,'veigar','blue',2800),target=player(room,'vayne','red',3020);
 p.level=18;p.ranks={Q:5,W:5,E:5,R:3};target.level=18;
 computeStats(p,room);computeStats(target,room);target.hp=target.stats.maxHp;
 const baseline=p.stats.skillAmpPct;
 assert.equal(config.skills.P.params.skillAmpPerStack,.005);
 for(const count of [150,300]){
   p.heroMatchState.veigarStacks=count;computeStats(p,room);
   assert.ok(Math.abs(p.stats.skillAmpPct-(baseline+count*.005))<1e-8);
   resetHeroState(p);computeStats(p,room);
   assert.ok(Math.abs(p.stats.skillAmpPct-(baseline+count*.005))<1e-8);
   assert.equal(p.heroMatchState.veigarStacks,count);
 }
 const hp=target.hp;
 p.heroMatchState.veigarStacks=150;computeStats(p,room);
 assert.ok(executeCast(room,p,'Q',3100,550));
 step(room,.3);
 assert.ok(target.hp<hp);assert.equal(p.heroMatchState.veigarStacks,151);
});
test('Veigar V2 cast pose cue is cosmetic and does not stop movement',()=>{
 const room=new GameRoom(),p=player(room,'veigar','blue',2800);player(room,'vayne','red',3000);
 p.moveTarget={x:2700,y:550};p.anim='walk';
 assert.ok(executeCast(room,p,'Q',3000,550));assert.equal(p.heroState.veigarArtCode,1);
 assert.ok(p.heroState.veigarArtUntil>room.time);assert.equal(p.anim,'walk');assert.equal(p.animTimer,0);
 const x=p.x;step(room,.2);assert.ok(p.x<x);
});
