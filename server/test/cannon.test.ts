import {test} from 'node:test';
import assert from 'node:assert/strict';
import {GameRoom} from '../src/gameRoom.js';
import {spawnMinionWave,updateMinions,updateProjectiles} from '../src/roomWorld.js';
import {applyDamage} from '../src/combat.js';
import {CHAMPIONS,MINION_BALANCE,MINION_WAVES,CANNON_FARM_MULTIPLIER,FARM_GROWTH,XP_REWARDS} from '../src/champions.js';
import {DT,LANE_Y} from '../src/constants.js';
import {checkTerrainCollision} from '../src/physics.js';
import type {WebSocket} from 'ws';

function player(room:GameRoom){
 const ws={readyState:1,send(){}} as unknown as WebSocket,id=room.handleConnect(ws);
 room.handleMessage(id,JSON.stringify({type:'join',username:'farmer',championId:'vayne',team:'blue'}));
 const p=room.players.get(id)!;p.x=3000;p.y=LANE_Y;return p;
}
function near(a:number,b:number){assert.ok(Math.abs(a-b)<1e-6,`${a} != ${b}`);}
test('4 melee plus 4 ranged per team; every third wave adds exactly one cannon, resets on rematch',()=>{
 const room=new GameRoom();
 for(let wave=1;wave<=6;wave++){
  room.minions.clear();spawnMinionWave(room);
  assert.equal(room.waveCount,wave);
  for(const team of ['blue','red']){
   const m=[...room.minions.values()].filter(x=>x.team===team);
   assert.equal(m.filter(x=>x.minionType==='melee').length,MINION_WAVES.meleeCount);
   assert.equal(m.filter(x=>x.minionType==='caster').length,MINION_WAVES.casterCount);
   assert.equal(m.filter(x=>x.minionType==='cannon').length,wave%MINION_WAVES.cannonEvery===0?1:0);
   assert.ok(m.every(x=>!checkTerrainCollision(room,x.x,x.y,x.radius)));
   for(let i=0;i<m.length;i++)for(let j=i+1;j<m.length;j++)assert.ok(Math.hypot(m[i].x-m[j].x,m[i].y-m[j].y)>=m[i].radius+m[j].radius);
  }
 }
 room.resetWorld();assert.equal(room.waveCount,0);spawnMinionWave(room);
 assert.equal([...room.minions.values()].filter(m=>m.minionType==='cannon').length,0);
});
test('cannon last hit gives exactly 3x ordinary permanent attribute reward but counts as one CS',()=>{
 const room=new GameRoom(),p=player(room);
 for(let i=0;i<3;i++)spawnMinionWave(room);
 const cannon=[...room.minions.values()].find(m=>m.minionType==='cannon'&&m.team==='red')!;
 const before={...p.stats};cannon.x=p.x;cannon.y=p.y;
 assert.equal(CANNON_FARM_MULTIPLIER,3);
 applyDamage(room,p,cannon,10000,'true','aa');
 assert.equal(p.cs,1);assert.equal(p.cannonCs,1);
 near(p.stats.maxHp,before.maxHp+3*FARM_GROWTH.maxHp);
 near(p.stats.ad,before.ad+3*FARM_GROWTH.bonusAd);
 near(p.stats.armor,before.armor+3*FARM_GROWTH.armor);near(p.stats.mr,before.mr+3*FARM_GROWTH.mr);
 near(p.stats.as,before.as+3*CHAMPIONS.vayne.as*FARM_GROWTH.attackSpeedPct);
 near(p.xp,XP_REWARDS.minion.cannon+XP_REWARDS.lastHitBonus.cannon);
 applyDamage(room,p,cannon,10000,'true','aa');assert.equal(p.cannonCs,1);
 room.resetWorld();assert.equal(p.cs,0);assert.equal(p.cannonCs,0);
});
test('cannon uses configured HP, radius, ranged damage and larger projectile',()=>{
 const room=new GameRoom(),p=player(room);
 for(let i=0;i<3;i++)spawnMinionWave(room);
 const m=[...room.minions.values()].find(m=>m.minionType==='cannon'&&m.team==='red')!;
 room.minions.clear();room.minions.set(m.id,m);
 assert.equal(m.maxHp,MINION_BALANCE.cannon.hp);assert.equal(m.radius,MINION_BALANCE.cannon.radius);
 m.x=p.x+250;m.y=p.y;m.aaCooldown=0;
 updateMinions(room,DT);
 const pr=room.projectiles.find(x=>x.ownerId===m.id)!;
 assert.equal(pr.visual,'cannon_shot');assert.equal(pr.radius,MINION_BALANCE.cannon.projectileRadius);
 assert.equal(pr.damage,MINION_BALANCE.cannon.ad);assert.equal(pr.speed,MINION_BALANCE.cannon.projectileSpeed);
 const hp=p.hp;for(let i=0;i<20;i++)updateProjectiles(room,DT);assert.ok(p.hp<hp);
});
