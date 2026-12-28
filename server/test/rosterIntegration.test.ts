import {test} from 'node:test';
import assert from 'node:assert/strict';
import type {WebSocket} from 'ws';
import {GameRoom} from '../src/gameRoom.js';
import type {ChampionId} from '../src/champions.js';
import {computeStats} from '../src/combat.js';
import {executeCast} from '../src/skills.js';
import {updateProjectiles} from '../src/roomWorld.js';
import {isUntargetable} from '../src/heroKits.js';
import {DT,LANE_Y} from '../src/constants.js';
import garen from '../src/config/garen.json' with {type:'json'};

function join(room:GameRoom,championId:ChampionId,team:'blue'|'red',x:number){
  const ws={readyState:1,send(){}} as unknown as WebSocket;
  const id=room.handleConnect(ws);
  room.handleMessage(id,JSON.stringify({type:'join',username:championId,championId,team}));
  const p=room.players.get(id)!;
  assert.equal(p.championId,championId);
  p.x=x;p.y=LANE_Y;p.level=6;p.ranks={Q:1,W:1,E:1,R:1};
  computeStats(p,room);p.hp=p.stats.maxHp;p.mp=p.stats.maxMp;
  return p;
}

test('Vi R cancels an in-flight lock when the victim becomes untargetable, with no impact or passive shield',()=>{
  const room=new GameRoom();
  const vi=join(room,'vi','blue',3000),yi=join(room,'masteryi','red',3150);
  const yiHp=yi.hp;
  assert.ok(executeCast(room,vi,'R',yi.x,yi.y,yi.id));
  assert.equal(vi.dash?.kind,'vi_r');
  assert.ok(vi.unstoppable);
  assert.ok(executeCast(room,yi,'Q',vi.x,vi.y,vi.id));
  assert.ok(isUntargetable(yi));
  room.step(DT);
  assert.equal(vi.dash,null);
  assert.equal(vi.unstoppable,false);
  assert.equal(vi.shields.length,0);
  assert.equal(yi.hp,yiHp);
  assert.ok(!room.effects.some(e=>e.kind==='vi_r_slam'));
});

test('Pantheon frontal E blocks Garen empowered AA damage but does not negate the silence on legitimate contact',()=>{
  const room=new GameRoom();
  const pan=join(room,'pantheon','red',3000),g=join(room,'garen','blue',3055);
  const hp=pan.hp;
  assert.ok(executeCast(room,pan,'E',pan.x+100,pan.y));
  assert.ok(executeCast(room,g,'Q'));
  room.firePlayerAutoAttack(g,pan,false);
  assert.equal(pan.hp,hp);
  assert.equal(pan.silenceRemaining,garen.skills.Q.params.silenceDuration);
});

test('Pantheon frontal E blocks a ranged AA damage but preserves Ashe frost on projectile impact',()=>{
  const room=new GameRoom();
  const pan=join(room,'pantheon','red',3000),ashe=join(room,'ashe','blue',3100);
  const hp=pan.hp;
  assert.ok(executeCast(room,pan,'E',pan.x+100,pan.y));
  room.firePlayerAutoAttack(ashe,pan,false);
  assert.equal(room.projectiles.length,1);
  updateProjectiles(room,1);
  assert.equal(room.projectiles.length,0);
  assert.equal(pan.hp,hp);
  assert.ok(pan.slowRemaining>0);
  assert.ok(pan.slowPct>0);
});
