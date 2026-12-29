import test from 'node:test';
import assert from 'node:assert/strict';
import type {WebSocket} from 'ws';
import {GameRoom} from '../src/gameRoom.js';
import {computeStats} from '../src/combat.js';
import {executeCast} from '../src/skills.js';
import {castBlocksWalking,preservesWalkOnCast} from '../src/castMobility.js';
import {respawnSeconds} from '../src/respawnSchedule.js';
import {DT,LANE_Y,MINION_WAVE_INTERVAL,STRUCTURE_CONFIGS} from '../src/constants.js';
import type {ChampionId} from '../src/champions.js';
import type {SkillKey} from '../src/protocol.js';
function hero(room:GameRoom,id:ChampionId){const ws={readyState:1,send(){}} as unknown as WebSocket;const key=room.handleConnect(ws);room.handleMessage(key,JSON.stringify({type:'join',username:id,championId:id,team:'blue'}));const p=room.players.get(key)!;p.x=3000;p.y=LANE_Y;p.level=18;p.ranks={Q:5,W:5,E:5,R:3};computeStats(p,room);p.hp=p.stats.maxHp;p.mp=p.stats.maxMp;return p;}
for(const [id,key] of [['vayne','R'],['swain','R'],['morgana','R'],['braum','E'],['malphite','W'],['vi','E'],['garen','W'],['ashe','Q'],['masteryi','R'],['missfortune','W'],['tryndamere','R'],['blitzcrank','W'],['blitzcrank','E'],['ahri','W'],['annie','E'],['garen','Q'],['garen','E'],['jinx','Q'],['leona','Q'],['leona','W'],['masteryi','E'],['morgana','E'],['tryndamere','Q'],['tryndamere','W'],['xinzhao','Q'],['akali','W'],['pantheon','E']] as [ChampionId,SkillKey][]){
 test(`${id} ${key}: mobile stance never creates animation-based walking lock`,()=>{const room=new GameRoom(),p=hero(room,id);p.moveTarget={x:p.x+400,y:p.y};assert.ok(preservesWalkOnCast(id,key));
  if(id==='ashe'){p.heroState.asheFocus=4;p.heroState.asheFocusTimer=5;}
  assert.ok(executeCast(room,p,key,p.x+200,p.y,p.id),`${id} ${key} could not cast`);
  assert.equal(castBlocksWalking(p),false);const x=p.x;room.step(DT);assert.ok(p.x>x,`${id} stopped during ${key}`);
 });
}
test('actual Lux R windup is still movement-blocking',()=>{const room=new GameRoom(),p=hero(room,'lux');p.moveTarget={x:p.x+400,y:p.y};assert.ok(executeCast(room,p,'R',p.x+400,p.y));assert.equal(castBlocksWalking(p),true);const x=p.x;room.step(DT);assert.equal(p.x,x);});
test('respawn anchors, monotonic interpolation, wave cadence and eight tower ranges',()=>{assert.deepEqual([3,6,11,16,18].map(respawnSeconds),[8,16,24,32,42]);for(let l=3;l<18;l++)assert.ok(respawnSeconds(l+1)>respawnSeconds(l));assert.equal(MINION_WAVE_INTERVAL,20);const towers=STRUCTURE_CONFIGS.filter(s=>s.kind==='turret');assert.equal(towers.length,8);assert.ok(towers.every(t=>t.range===450));});
