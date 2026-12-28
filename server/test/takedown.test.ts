import {test} from 'node:test';
import assert from 'node:assert/strict';
import type {WebSocket} from 'ws';
import {GameRoom} from '../src/gameRoom.js';
import {applyCC,applyDamage} from '../src/combat.js';
import {getSkillGeometry,MULTIKILL_WINDOW_SECONDS,TAKEDOWN_MANA_RESTORE_PCT} from '../src/champions.js';
import {LANE_Y} from '../src/constants.js';
import type {KillFeedEvent} from '../src/protocol.js';
function player(room:GameRoom,name:string,team:'blue'|'red',hero='lux'){
 const feed:KillFeedEvent[]=[];
 const ws={readyState:1,send(raw:string){const m=JSON.parse(raw);if(m.type==='kill_feed')feed.push(m);}} as WebSocket;
 const id=room.handleConnect(ws);room.handleMessage(id,JSON.stringify({type:'join',username:name,championId:hero,team}));
 const p=room.players.get(id)!;p.x=3000;p.y=LANE_Y;p.hp=p.stats.maxHp;p.mp=0;return {p,feed};
}
test('killer and exactly eligible assistants restore 15% mana, one feed contains everyone',()=>{
 const room=new GameRoom(),{p:k,feed}=player(room,'Killer','blue'),{p:a}=player(room,'Damage','blue'),{p:c}=player(room,'Control','blue'),{p:b}=player(room,'Bystander','blue'),{p:e}=player(room,'Victim','red');
 applyDamage(room,a,e,5,'true','aa');applyCC(room,e,'stun',1,0,c.id);
 applyDamage(room,k,e,9999,'true','aa');
 for(const p of [k,a,c])assert.ok(Math.abs(p.mp-p.stats.maxMp*TAKEDOWN_MANA_RESTORE_PCT)<.001);
 assert.equal(b.mp,0);assert.equal(feed.length,1);assert.equal(feed[0].killerName,'Killer');assert.equal(feed[0].victimName,'Victim');
 assert.deepEqual(feed[0].assistants.map(x=>x.name).sort(),['Control','Damage']);
 applyDamage(room,k,e,9999,'true','aa');assert.equal(feed.length,1);
});
test('kill chains recognize 2–5 kills, expire by server clock and reset on death/rematch',()=>{
 const room=new GameRoom(),{p:k,feed}=player(room,'Killer','blue'),{p:e}=player(room,'Victim','red');
 function kill(){e.alive=true;e.hp=100;e.shields=[];applyDamage(room,k,e,99999,'true','aa');}
 for(let n=1;n<=5;n++){kill();assert.equal(feed.at(-1)?.multiKill,n);room.time+=1;}
 kill();assert.equal(feed.at(-1)?.multiKill,0);
 room.time+=MULTIKILL_WINDOW_SECONDS+.1;kill();assert.equal(feed.at(-1)?.multiKill,1);
 k.alive=true;k.hp=1;e.alive=true;applyDamage(room,e,k,9999,'true','aa');
 assert.equal(k.multiKillCount,0);room.resetWorld();assert.equal(k.multiKillCount,0);
});
test('caster range shared geometry matches requested balance changes',()=>{
 assert.equal(getSkillGeometry('blitzcrank','Q')?.range,432);
 assert.equal(getSkillGeometry('ahri','Q')?.range,504);
 assert.equal(getSkillGeometry('ahri','E')?.range,440);
});
