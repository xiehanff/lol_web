import test from 'node:test';
import assert from 'node:assert/strict';
import type {WebSocket} from 'ws';
import {GameRoom} from '../src/gameRoom.js';
import {applyDamage,computeStats,getStructureInvulnerable} from '../src/combat.js';
import {spawnMinionWave,updateMinions} from '../src/roomWorld.js';
import {DT,LANE_Y,RELIC_RESPAWN,getMapConfig} from '../src/constants.js';
import {getSkillGeometry,MINION_BALANCE} from '../src/champions.js';
function join(room:GameRoom,team:'blue'|'red'){
 const ws={readyState:1,send(){}} as unknown as WebSocket;const id=room.handleConnect(ws);
 room.handleMessage(id,JSON.stringify({type:'join',username:team,championId:'vayne',team}));const p=room.players.get(id)!;p.x=3600;p.y=LANE_Y;computeStats(p,room);return p;
}
test('inhibitor gates unlock in order, only attacking side receives one super per later wave',()=>{
 const room=new GameRoom(),blue=join(room,'blue'),red=join(room,'red');
 const enemy=room.structures.get('red_inhibitor')!,gate=room.structures.get('red_nexus_turret_top')!;
 assert.ok(getStructureInvulnerable(room,enemy));assert.ok(getStructureInvulnerable(room,gate));
 assert.equal(applyDamage(room,blue,enemy,999999,'true','aa'),0);
 spawnMinionWave(room);assert.equal([...room.minions.values()].filter(m=>m.minionType==='super').length,0);
 for(const id of ['red_turret','red_inner_turret']){const s=room.structures.get(id)!;assert.ok(applyDamage(room,blue,s,999999,'true','aa')>0);assert.equal(s.alive,false);}
 assert.equal(getStructureInvulnerable(room,enemy),false);assert.equal(getStructureInvulnerable(room,gate),true);
 assert.ok(applyDamage(room,blue,enemy,999999,'true','aa')>0);assert.equal(enemy.alive,false);assert.equal(room.matchState,'playing');assert.equal(getStructureInvulnerable(room,gate),false);
 spawnMinionWave(room);spawnMinionWave(room);const supers=[...room.minions.values()].filter(m=>m.minionType==='super');assert.equal(supers.length,2);assert.ok(supers.every(m=>m.team==='blue'));assert.ok(supers.every(m=>m.hp>MINION_BALANCE.cannon.hp&&m.ad>MINION_BALANCE.cannon.ad));
 for(const id of ['blue_turret','blue_inner_turret','blue_inhibitor'])applyDamage(room,red,room.structures.get(id)!,999999,'true','aa');
 spawnMinionWave(room);assert.equal([...room.minions.values()].filter(m=>m.minionType==='super'&&m.team==='red').length,1);
 room.resetWorld();spawnMinionWave(room);assert.equal([...room.minions.values()].filter(m=>m.minionType==='super').length,0);assert.ok(room.structures.get('red_inhibitor')?.alive);
});
test('super minion uses real melee damage and no ranged projectile',()=>{
 const room=new GameRoom(),blue=join(room,'blue'),red=join(room,'red');room.structures.get('red_inhibitor')!.alive=false;spawnMinionWave(room);
 const superMinion=[...room.minions.values()].find(m=>m.minionType==='super')!;room.minions.clear();room.minions.set(superMinion.id,superMinion);superMinion.x=3600;superMinion.y=LANE_Y;blue.x=3400;red.x=3630;red.y=LANE_Y;const hp=red.hp;updateMinions(room,DT);assert.ok(red.hp<hp);assert.equal(room.projectiles.length,0);
});
test('Lux R width and potion respawn use authoritative values, bridge is wider longitudinally only',()=>{
 const g=getSkillGeometry('lux','R');assert.equal(g?.kind,'line');if(g?.kind==='line')assert.equal(g.corridorRadius,36.45);
 assert.equal(RELIC_RESPAWN,80);const m=getMapConfig();assert.equal(m.worldW,7200);assert.equal(m.bridgeBottom-m.bridgeTop,800);
});
