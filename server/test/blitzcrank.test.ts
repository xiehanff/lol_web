import {decodeTestFrame} from './snapshotWire.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { WebSocket } from 'ws';
import hero from '../src/config/blitzcrank.json' with { type: 'json' };
import { GameRoom } from '../src/gameRoom.js';
import { applyDamage, computeStats } from '../src/combat.js';
import { executeCast } from '../src/skills.js';
import type { PlayerEntity } from '../src/types.js';
import type { ChampionId } from '../src/champions.js';
import { DT, LANE_Y } from '../src/constants.js';

function join(room: GameRoom, id: ChampionId, team: 'blue' | 'red' = 'blue'): PlayerEntity {
  const ws = { readyState: 1, send() {} } as unknown as WebSocket;
  const key = room.handleConnect(ws);
  room.handleMessage(key, JSON.stringify({ type: 'join', username: id, championId: id, team }));
  const p = room.players.get(key)!;
  assert.equal(p.championId, id);
  p.x = 3000;
  p.y = LANE_Y;
  p.level = 6;
  p.ranks = { Q: 1, W: 1, E: 1, R: 1 };
  computeStats(p, room);
  p.hp = p.stats.maxHp;
  p.mp = p.stats.maxMp;
  return p;
}

function step(room: GameRoom, seconds: number): void {
  for (let i = 0; i < Math.ceil(seconds / DT); i++) room.step(DT);
}

test('Blitz hook stops at first enemy, pulls toward caster without damaging farther target', () => {
  const room = new GameRoom();
  const blitz = join(room, 'blitzcrank');
  // Insert the farther enemy first: collision selection must be geometric.
  const far = join(room, 'vi', 'red');
  const near = join(room, 'vayne', 'red');
  far.x = blitz.x + 300;
  near.x = blitz.x + 165;
  const nearHp = near.hp, farHp = far.hp;
  assert.ok(executeCast(room, blitz, 'Q', blitz.x + hero.skills.Q.params.range, blitz.y));
  step(room, 0.8);
  assert.ok(near.hp < nearHp);
  assert.ok(near.x < blitz.x + 100);
  assert.ok(near.x >= blitz.x);
  assert.equal(far.hp, farHp);
});

test('Blitz low-health mana barrier absorbs imminent damage and enters cooldown once', () => {
  const room = new GameRoom();
  const blitz = join(room, 'blitzcrank');
  const enemy = join(room, 'vayne', 'red');
  blitz.mp = 100;
  blitz.hp = blitz.stats.maxHp * hero.skills.P.params.thresholdPct + 5;
  const hp = blitz.hp;
  applyDamage(room, enemy, blitz, 30, 'true', 'aa');
  assert.equal(blitz.hp, hp);
  assert.equal(blitz.heroState.barrierCd, hero.skills.P.params.cd);
  assert.equal(blitz.shields.reduce((sum,s)=>sum+s.amount,0), 10);
  applyDamage(room, enemy, blitz, 30, 'true', 'aa');
  assert.equal(blitz.hp, hp - 20);
  assert.equal(blitz.shields.length, 0);
});

test('Blitz P activates against physical and true damage despite an incompatible surviving magic shield', () => {
  for (const dmgType of ['physical', 'true'] as const) {
    const room = new GameRoom();
    const blitz = join(room, 'blitzcrank');
    const enemy = join(room, 'vayne', 'red');
    blitz.hp = 20;
    blitz.mp = 467;
    const magic = { source: 'other' as const, amount: 400, remaining: 3, magicOnly: true };
    blitz.shields.push(magic);
    const raw = dmgType === 'physical' ? 80 * (100 + blitz.stats.armor) / 100 : 80;
    applyDamage(room, enemy, blitz, raw, dmgType, 'aa');
    assert.equal(blitz.alive, true, `P must prevent the premature ${dmgType} death`);
    assert.equal(blitz.hp, 20);
    assert.equal(blitz.heroState.barrierCd, hero.skills.P.params.cd);
    assert.equal(magic.amount, 400);
    assert.ok(Math.abs(blitz.shields.filter(s => !s.magicOnly).reduce((sum, s) => sum + s.amount, 0) -
      (467 * hero.skills.P.params.manaShieldRatio - 80)) < 1e-6);
  }
});

test('Blitz P only triggers for HP-threatening overflow and counts both matching shield types on magic damage', () => {
  const room = new GameRoom();
  const blitz = join(room, 'blitzcrank');
  const enemy = join(room, 'vayne', 'red');
  blitz.hp = 20;
  blitz.mp = 100;
  const normal = { source: 'other' as const, amount: 40, remaining: 3 };
  const magic = { source: 'other' as const, amount: 60, remaining: 3, magicOnly: true };
  blitz.shields.push(normal, magic);
  const magicRaw = (amount: number) => amount * (100 + blitz.stats.mr) / 100;
  applyDamage(room, enemy, blitz, magicRaw(80), 'magic', 'aa');
  assert.equal(blitz.hp, 20);
  assert.equal(blitz.heroState.barrierCd ?? 0, 0);
  assert.ok(Math.abs(normal.amount - 20) < 1e-6);
  assert.ok(!blitz.shields.includes(magic));
  applyDamage(room, enemy, blitz, magicRaw(30), 'magic', 'aa');
  assert.equal(blitz.hp, 20);
  assert.equal(blitz.heroState.barrierCd, hero.skills.P.params.cd);
  assert.ok(Math.abs(blitz.shields.reduce((sum, s) => sum + s.amount, 0) - 30) < 1e-6);
});

test('Blitz P does not activate if an ordinary shield alone fully absorbs physical, magic or true damage', () => {
  for (const dmgType of ['physical', 'magic', 'true'] as const) {
    const room = new GameRoom();
    const blitz = join(room, 'blitzcrank');
    const enemy = join(room, 'vayne', 'red');
    blitz.hp = 20;
    blitz.mp = 100;
    // Persistent shields also qualify when their expiry is Infinity.
    const normal = { source: 'other' as const, amount: 50, remaining: Infinity };
    blitz.shields.push(normal);
    const resistance = dmgType === 'physical' ? blitz.stats.armor : dmgType === 'magic' ? blitz.stats.mr : 0;
    applyDamage(room, enemy, blitz, 35 * (100 + resistance) / 100, dmgType, 'aa');
    assert.equal(blitz.hp, 20);
    assert.equal(blitz.heroState.barrierCd ?? 0, 0);
    assert.equal(blitz.shields.length, 1);
    assert.ok(Math.abs(normal.amount - 15) < 1e-6);
  }
});

test('Blitz P and actual damage ignore expired normal and magic shields for every damage type', () => {
  for (const dmgType of ['physical', 'magic', 'true'] as const) {
    const room = new GameRoom();
    const blitz = join(room, 'blitzcrank');
    const enemy = join(room, 'vayne', 'red');
    blitz.hp = 20;
    blitz.mp = 100;
    blitz.shields.push(
      { source: 'other', amount: 500, remaining: 0 },
      { source: 'other', amount: 500, remaining: -0.01, magicOnly: true },
    );
    const resistance = dmgType === 'physical' ? blitz.stats.armor : dmgType === 'magic' ? blitz.stats.mr : 0;
    const raw = (amount: number) => amount * (100 + resistance) / 100;
    applyDamage(room, enemy, blitz, raw(35), dmgType, 'aa');
    assert.equal(blitz.hp, 20);
    assert.equal(blitz.heroState.barrierCd, hero.skills.P.params.cd);
    assert.equal(blitz.shields.length, 1);
    assert.ok(Math.abs(blitz.shields[0].amount - 5) < 1e-6);
    applyDamage(room, enemy, blitz, raw(30), dmgType, 'aa');
    assert.equal(blitz.alive, false, 'P is on cooldown; expired shields cannot prevent lethal damage');
    assert.equal(blitz.hp, 0);
  }
});

test('Blitz overdrive preserves walking order, boosts speed then exhausts; E resets attack and knocks up', () => {
  const room = new GameRoom();
  const blitz = join(room, 'blitzcrank');
  blitz.moveTarget = { x: blitz.x + 400, y: blitz.y };
  const baseMs = blitz.stats.ms, baseAs = blitz.stats.as;
  assert.ok(executeCast(room, blitz, 'W'));
  assert.ok(blitz.moveTarget);
  computeStats(blitz, room);
  assert.ok(blitz.stats.ms > baseMs);
  assert.ok(blitz.stats.as > baseAs);
  step(room, hero.skills.W.params.duration + DT);
  assert.ok(blitz.stats.ms < baseMs);
  step(room, hero.skills.W.params.slowDuration + DT);
  assert.equal(blitz.stats.ms, baseMs);

  const enemy = join(room, 'vayne', 'red');
  enemy.x = blitz.x + 45;
  enemy.y = blitz.y;
  blitz.ranks.R = 0;
  blitz.aaCooldown = 3;
  assert.ok(executeCast(room, blitz, 'E'));
  assert.equal(blitz.aaCooldown, 0);
  assert.equal(executeCast(room, blitz, 'E'), false);
  room.handleMessage(blitz.id, JSON.stringify({ type: 'attack', targetId: enemy.id }));
  step(room, 0.4);
  assert.equal(enemy.ccHardType, 'knockup');
  assert.equal(blitz.heroState.powerFist, 0);
});

test('Blitz R strips shield before damage and silences enemy; misses beyond radius', () => {
  const room = new GameRoom();
  const blitz = join(room, 'blitzcrank');
  const near = join(room, 'vayne', 'red');
  const far = join(room, 'vi', 'red');
  near.x = blitz.x + 60;
  far.x = blitz.x + hero.skills.R.params.radius + far.radius + 10;
  near.shields.push({ source: 'other', amount: 5000, remaining: 10 });
  const nearHp = near.hp, farHp = far.hp;
  assert.ok(executeCast(room, blitz, 'R'));
  assert.equal(near.shields.length, 0);
  assert.ok(near.hp < nearHp);
  assert.equal(far.hp, farHp);
  assert.equal(executeCast(room, near, 'Q', near.x, near.y + 100), false);
});



test('Blitz R ready marks a melee target once and resolves delayed lightning without another attack', () => {
  const room = new GameRoom();
  const blitz = join(room, 'blitzcrank');
  const target = join(room, 'vayne', 'red');
  target.x = blitz.x + 45;
  room.handleMessage(blitz.id, JSON.stringify({ type: 'attack', targetId: target.id }));
  step(room, 0.4);
  assert.equal(blitz.heroMarks.size, 1);
  const hpAfterAttack = target.hp;
  // Cancel continued autos so the health change can only be the delayed mark.
  blitz.attackTargetId = null;
  blitz.moveTarget = null;
  step(room, hero.skills.R.params.passiveDelay + 0.1);
  assert.equal(blitz.heroMarks.size, 0);
  assert.ok(target.hp < hpAfterAttack);
});

test('Blitz confirmed power-fist attack retains a short authoritative pose cue after charge consumed',()=>{
  const room=new GameRoom(),blitz=join(room,'blitzcrank'),enemy=join(room,'vayne','red');
  enemy.x=blitz.x+45;enemy.y=blitz.y;
  const snapshots:Record<string,unknown>[]=[];
  blitz.ws.send=((raw:string)=>{const data=decodeTestFrame(blitz.ws,raw);if(data.type==='snapshot'){const p=data.players.find((x:{id:string})=>x.id===blitz.id);if(p)snapshots.push(p);}}) as typeof blitz.ws.send;
  assert.ok(executeCast(room,blitz,'E'));
  room.handleMessage(blitz.id,JSON.stringify({type:'attack',targetId:enemy.id}));
  step(room,.4);
  assert.ok(snapshots.some(p=>p.blitzEAttack===true));
  assert.equal(blitz.heroState.powerFist,0);
  step(room,2);
  assert.equal(snapshots.at(-1)?.blitzEAttack,undefined);
});
