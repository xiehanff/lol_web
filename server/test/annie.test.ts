import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { WebSocket } from 'ws';
import { GameRoom } from '../src/gameRoom.js';
import { DT } from '../src/constants.js';
import { applyDamage } from '../src/combat.js';
import { executeCast } from '../src/skills.js';
import { annieKit } from '../src/annieSkills.js';
import type { ChampionId } from '../src/champions.js';

function player(room: GameRoom, champ: ChampionId, team: 'blue' | 'red', x: number, y = 550) {
  const ws = { readyState: 1, send() {} } as unknown as WebSocket;
  const id = room.handleConnect(ws);
  room.handleMessage(id, JSON.stringify({ type: 'join', username: champ, championId: champ, team }));
  const p = room.players.get(id)!;
  p.x = x; p.y = y; p.level = 6; p.ranks.R = 1; p.mp = 250;
  return p;
}

test('Annie begins fully charged, Q stun is snapshotted at cast, and a kill refunds mana and cooldown', () => {
  const room = new GameRoom();
  const p = player(room, 'annie', 'blue', 2800);
  const target = player(room, 'vayne', 'red', 2940);
  assert.equal(p.heroState.annieStacks, 4);
  assert.ok(executeCast(room, p, 'Q', target.x, target.y, target.id));
  assert.equal(p.heroState.annieStacks, 0);
  for (let i = 0; i < 8; i++) room.step(DT);
  assert.equal(target.ccHardType, 'stun');
  assert.ok(target.ccHardRemaining > 0);
  p.cooldowns.Q = 0;
  p.animTimer = 0;
  p.mp = 200;
  target.hp = 1;
  assert.ok(executeCast(room, p, 'Q', target.x, target.y, target.id));
  for (let i = 0; i < 8; i++) room.step(DT);
  assert.equal(target.alive, false);
  assert.ok(p.mp >= 199);
  assert.ok(p.cooldowns.Q <= 2.1);
  assert.equal(p.heroState.annieStacks, 1);
});

test('Annie W charged stun hits cone targets only, and E shields ally without consuming full charge', () => {
  const room = new GameRoom();
  const p = player(room, 'annie', 'blue', 1400);
  const ally = player(room, 'vi', 'blue', 1450, 600);
  const inside = player(room, 'vayne', 'red', 1510);
  const outside = player(room, 'malphite', 'red', 1300);
  assert.ok(executeCast(room, p, 'E', ally.x, ally.y, ally.id));
  assert.equal(p.heroState.annieStacks, 4);
  assert.ok(ally.shields.some(s => s.amount > 0));
  assert.ok(ally.hasteRemaining > 0);
  const before = inside.hp;
  applyDamage(room, inside, ally, 6, 'physical', 'aa');
  const reflected = inside.hp;
  assert.ok(reflected < before);
  applyDamage(room, inside, ally, 6, 'physical', 'aa');
  assert.ok(inside.hp<reflected,'Every hit while the shield survives reflects');
  assert.ok(executeCast(room, p, 'W', inside.x, inside.y));
  assert.equal(p.heroState.annieStacks, 0);
  assert.equal(inside.ccHardType, 'stun');
  assert.equal(outside.ccHardType, null);
});

test('Annie R applies charged AoE and creates a timed autonomous summon', () => {
  const room = new GameRoom();
  const p = player(room, 'annie', 'blue', 1400);
  const target = player(room, 'vayne', 'red', 1620);
  const before = target.hp;
  assert.ok(executeCast(room, p, 'R', target.x, target.y));
  assert.equal(p.heroState.annieStacks, 0);
  assert.ok(target.hp < before);
  assert.equal(target.ccHardType, 'stun');
  const summon = [...room.minions.values()].find(m => m.summon?.ownerId === p.id)!;
  assert.ok(summon && summon.alive);
  assert.equal(summon.team, p.team);
  assert.ok(summon.summon!.remaining > 0);
  const afterLanding = target.hp;
  for (let i = 0; i < 45; i++) room.step(DT);
  assert.ok(target.hp < afterLanding, 'Tibbers should deal burn or attack damage autonomously');
  annieKit.reset?.(p);
  assert.equal(p.heroState.annieStacks, 4);
});

test('Annie E reflects every actual mitigated hit, including skills, until its shield breaks',()=>{
  const room=new GameRoom(),p=player(room,'annie','blue',3000),enemy=player(room,'vayne','red',3100);
  assert.ok(executeCast(room,p,'E',p.x,p.y,p.id));
  const before=enemy.hp,own=p.hp;
  const a=applyDamage(room,enemy,p,10,'physical','aa');
  const b=applyDamage(room,enemy,p,15,'magic','skill');
  assert.ok(Math.abs(before-enemy.hp-a-b)<1e-6);
  assert.equal(p.hp,own);assert.ok(p.shields.length);
  const prior=enemy.hp,c=applyDamage(room,enemy,p,100,'true','skill');
  assert.equal(c,100);assert.ok(Math.abs(prior-enemy.hp-100)<1e-6);assert.equal(p.shields.length,0);assert.ok(p.hp<own);
  const after=enemy.hp;applyDamage(room,enemy,p,10,'true','skill');assert.equal(enemy.hp,after);
});

test('Annie E does not reflect reflected damage, multiply overlapping shields, or reflect after expiry',()=>{
  const room=new GameRoom(),p=player(room,'annie','blue',3000),enemy=player(room,'annie','red',3100);
  assert.ok(executeCast(room,p,'E'));p.cooldowns.E=0;assert.ok(executeCast(room,p,'E'));
  assert.ok(executeCast(room,enemy,'E'));
  const before=enemy.shields[0].amount;
  applyDamage(room,enemy,p,10,'true','skill');
  assert.equal(enemy.shields[0].amount,before-10);
  assert.equal(p.shields.reduce((n,s)=>n+s.amount,0),110);
  for(const s of p.shields)s.remaining=0;
  const after=enemy.shields[0].amount;
  applyDamage(room,enemy,p,10,'true','skill');assert.equal(enemy.shields[0].amount,after);
});
