import {test} from 'node:test';
import assert from 'node:assert/strict';
import type {WebSocket} from 'ws';
import {GameRoom} from '../src/gameRoom.js';
import {computeStats} from '../src/combat.js';
import {castVayne} from '../src/vayneSkills.js';
import {LANE_Y} from '../src/constants.js';
function player(room:GameRoom,championId:'vayne'|'garen',team:'blue'|'red',x:number){
  const ws={readyState:1,send(){}} as unknown as WebSocket,id=room.handleConnect(ws);
  room.handleMessage(id,JSON.stringify({type:'join',username:id,championId,team}));
  const p=room.players.get(id)!;p.x=x;p.y=LANE_Y;p.level=6;p.ranks={Q:1,W:1,E:1,R:1};
  computeStats(p,room);p.hp=p.stats.maxHp;p.mp=p.stats.maxMp;return p;
}
test('vayne R launch visual fixed at firing for AA and E, not damage or projectile identity',()=>{
  const room=new GameRoom(),v=player(room,'vayne','blue',3000),target=player(room,'garen','red',3100);
  room.firePlayerAutoAttack(v,target,false);
  assert.ok(castVayne(room,v,'E',target.x,target.y,0,target.id));
  const [normalAA,normalE]=room.projectiles;
  assert.equal(normalAA.visual,'vayne_aa');assert.equal(normalE.visual,'vayne_e');
  v.cooldowns.E=0;v.vayneRRemaining=1;
  room.firePlayerAutoAttack(v,target,false);
  assert.ok(castVayne(room,v,'E',target.x,target.y,0,target.id));
  const [rAA,rE]=room.projectiles.slice(2);
  assert.equal(rAA.visual,'vayne_r_aa');assert.equal(rE.visual,'vayne_r_e');
  for(const [a,b] of [[normalAA,rAA],[normalE,rE]]){
    assert.equal(a.kind,b.kind);assert.equal(a.speed,b.speed);assert.equal(a.radius,b.radius);
    assert.equal(a.targetId,b.targetId);assert.equal(a.damage,b.damage);
  }
  v.vayneRRemaining=0;
  assert.equal(rAA.visual,'vayne_r_aa');assert.equal(rE.visual,'vayne_r_e');
  room.firePlayerAutoAttack(v,target,false);assert.equal(room.projectiles.at(-1)?.visual,'vayne_aa');
});
