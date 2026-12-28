import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { WebSocket } from 'ws';
import hero from '../src/config/garen.json' with { type: 'json' };
import { GameRoom } from '../src/gameRoom.js';
import { applyCC, applyDamage, computeStats, getMagicShield } from '../src/combat.js';
import { executeCast } from '../src/skills.js';
import { spawnMinionWave } from '../src/roomWorld.js';
import { garenKit } from '../src/garenSkills.js';
import { addShield } from '../src/heroRuntime.js';
import type { PlayerEntity } from '../src/types.js';
import type { ChampionId } from '../src/champions.js';
import { DT, LANE_Y } from '../src/constants.js';

const { P, Q, W, E, R } = hero.skills;
const near = (actual: number, expected: number, epsilon = 1e-6): void =>
  assert.ok(Math.abs(actual - expected) < epsilon, actual + ' != ' + expected);

function join(room: GameRoom, championId: ChampionId, team: 'blue' | 'red' = 'blue'): PlayerEntity {
  const ws = { readyState: 1, send() {} } as unknown as WebSocket;
  const id = room.handleConnect(ws);
  room.handleMessage(id, JSON.stringify({ type: 'join', username: championId, championId, team }));
  const p = room.players.get(id)!;
  assert.equal(p.championId, championId);
  p.x = 3000;
  p.y = LANE_Y;
  p.level = 6;
  p.ranks = { Q: 1, W: 1, E: 1, R: 1 };
  computeStats(p, room);
  p.hp = p.stats.maxHp;
  p.mp = p.stats.maxMp;
  return p;
}

function run(room: GameRoom, seconds: number): void {
  for (let i = 0; i < Math.ceil(seconds / DT); i++) room.step(DT);
}

test('Garen P only pauses on enemy champion/turret damage and resumes precisely', () => {
  const room = new GameRoom();
  const garen = join(room, 'garen');
  const enemy = join(room, 'vayne', 'red');
  const turret = room.structures.get('red_turret')!;
  spawnMinionWave(room);
  const minion = [...room.minions.values()].find(m => m.team === 'red')!;
  garen.hp = garen.stats.maxHp / 2;
  assert.equal(garen.stats.maxMp, 0);

  const initial = garen.hp;
  const expectedRate = P.params.regenPctPerSecondMin +
    (P.params.regenPctPerSecondMax - P.params.regenPctPerSecondMin) *
    (garen.level - 1) / (P.params.levelCap - 1);
  garenKit.tick!(room, garen, 1);
  near(garen.hp, initial + garen.stats.maxHp * expectedRate);

  applyDamage(room, minion, garen, 10, 'true', 'minion');
  assert.equal(garenKit.passive!(garen).active, true);
  applyDamage(room, enemy, garen, 10, 'true', 'aa');
  const hurt = garen.hp;
  assert.equal(garenKit.passive!(garen).cd, P.params.recharge);
  garenKit.tick!(room, garen, 1);
  near(garen.hp, hurt);
  applyDamage(room, turret, garen, 10, 'true', 'turret');
  const turretHurt = garen.hp;
  assert.equal(garenKit.passive!(garen).cd, P.params.recharge);
  garenKit.tick!(room, garen, P.params.recharge + 0.25);
  near(garen.hp, turretHurt + garen.stats.maxHp * expectedRate * 0.25);
  assert.equal(garenKit.passive!(garen).active, true);
});

test('Garen Q cleans movement slow, preserves other status, resets AA and consumes enhanced strike', () => {
  const room = new GameRoom();
  const garen = join(room, 'garen');
  const enemy = join(room, 'vayne', 'red');
  enemy.x += 55;
  const baseMs = garen.stats.ms;
  const baseRange = garen.stats.range;
  garen.slowRemaining = 3;
  garen.slowPct = 0.4;
  garen.asSlowRemaining = 2;
  garen.asSlowPct = 0.3;
  garen.aaCooldown = 2;
  garen.aaWindup = 0.1;
  garen.aaWindupTargetId = enemy.id;
  garen.moveTarget = { x: garen.x + 60, y: garen.y };

  assert.ok(executeCast(room, garen, 'Q'));
  assert.equal(garen.aaCooldown, 0);
  assert.equal(garen.aaWindup, 0);
  assert.equal(garen.aaWindupTargetId, null);
  assert.equal(garen.slowPct, 0);
  assert.equal(garen.slowRemaining, 0);
  assert.equal(garen.asSlowRemaining, 2);
  assert.ok(garen.moveTarget);
  computeStats(garen, room);
  near(garen.stats.ms, baseMs * (1 + Q.params.speedPct));
  near(garen.stats.range, baseRange + Q.params.bonusRange);
  const before = enemy.hp;
  room.firePlayerAutoAttack(garen, enemy, false);
  assert.equal(garen.heroState.qEmpower, 0);
  near(enemy.silenceRemaining, Q.params.silenceDuration);
  near(before - enemy.hp, (garen.stats.ad * (1 + Q.params.adRatio) + Q.params.bonusDmg[0]) * 100 / (100 + enemy.stats.armor));
  computeStats(garen, room);
  near(garen.stats.range, baseRange);
  garenKit.tick!(room, garen, Q.params.empowerDuration + Q.params.speedDuration[0]);
  computeStats(garen, room);
  near(garen.stats.ms, baseMs);
});

test('Garen W reduces physical/magic damage, not true damage; opening tenacity excludes displacement', () => {
  const room = new GameRoom();
  const garen = join(room, 'garen');
  const enemy = join(room, 'vi', 'red');

  assert.ok(executeCast(room, garen, 'W'));
  near(applyDamage(room, enemy, garen, 100, 'physical', 'aa'),
    100 * 100 / (100 + garen.stats.armor) * (1 - W.params.damageReductionPct[0]));
  near(applyDamage(room, enemy, garen, 100, 'magic', 'aa'),
    100 * 100 / (100 + garen.stats.mr) * (1 - W.params.damageReductionPct[0]));
  near(applyDamage(room, enemy, garen, 100, 'true', 'aa'), 100);
  assert.ok(applyCC(room, garen, 'root', 1.5, 0, enemy.id));
  near(garen.rootRemaining, 1.5 * (1 - W.params.tenacityPct));
  assert.ok(applyCC(room, garen, 'stun', 1.25, 0, enemy.id));
  near(garen.ccHardRemaining, 1.25 * (1 - W.params.tenacityPct));
  assert.ok(applyCC(room, garen, 'knockup', 1.1, 0, enemy.id));
  near(garen.ccHardRemaining, 1.1);

  garenKit.tick!(room, garen, W.params.tenacityDuration + 0.01);
  assert.ok(applyCC(room, garen, 'silence', 1, 0, enemy.id));
  near(garen.silenceRemaining, 1);
  // Reduction continues through the remainder of Courage, but not afterwards.
  near(applyDamage(room, enemy, garen, 100, 'magic', 'aa'),
    100 * 100 / (100 + garen.stats.mr) * (1 - W.params.damageReductionPct[0]));
  garenKit.tick!(room, garen, W.params.duration);
  near(applyDamage(room, enemy, garen, 100, 'magic', 'aa'), 100 * 100 / (100 + garen.stats.mr));
});

test('Garen W absorbs reduced magic damage first, skips physical and true damage, and leaks only overflow', () => {
  const room = new GameRoom();
  const garen = join(room, 'garen');
  const enemy = join(room, 'vi', 'red');
  garen.ranks.W = 3;
  assert.ok(executeCast(room, garen, 'W'));
  const capacity = W.params.magicShield[2] + garen.stats.maxHp * W.params.magicShieldMaxHpPct;
  const reduction = 1 - W.params.damageReductionPct[2];
  const magicFactor = 100 / (100 + garen.stats.mr) * reduction;
  const physicalFactor = 100 / (100 + garen.stats.armor) * reduction;
  near(getMagicShield(garen), capacity);

  const hp = garen.hp;
  applyDamage(room, enemy, garen, 100, 'physical', 'aa');
  near(garen.hp, hp - 100 * physicalFactor);
  near(getMagicShield(garen), capacity);
  const afterPhysical = garen.hp;
  applyDamage(room, enemy, garen, 40, 'true', 'aa');
  near(garen.hp, afterPhysical - 40);
  near(getMagicShield(garen), capacity);

  // A normal shield that expires earlier must remain intact while the typed
  // shield still handles magic damage. Physical / true damage can use it.
  addShield(garen, 50, 1);
  const beforeMagic = garen.hp;
  applyDamage(room, enemy, garen, capacity / magicFactor / 2, 'magic', 'aa');
  near(garen.hp, beforeMagic);
  near(getMagicShield(garen), capacity / 2);
  near(garen.shields.filter(s => !s.magicOnly).reduce((sum, s) => sum + s.amount, 0), 50);
  applyDamage(room, enemy, garen, 50, 'true', 'aa');
  near(garen.hp, beforeMagic);
  near(getMagicShield(garen), capacity / 2);

  applyDamage(room, enemy, garen, (capacity / 2 + 17) / magicFactor, 'magic', 'aa');
  near(garen.hp, beforeMagic - 17);
  near(getMagicShield(garen), 0);
  assert.equal(garenKit.skillState!(garen, 'W').active, true);
});

test('Garen W magic shield expires with Courage and is cleared immediately on death', () => {
  const room = new GameRoom();
  const garen = join(room, 'garen');
  const enemy = join(room, 'vi', 'red');
  assert.ok(executeCast(room, garen, 'W'));
  run(room, W.params.duration - 2 * DT);
  assert.ok(getMagicShield(garen) > 0);
  run(room, 3 * DT);
  near(getMagicShield(garen), 0);
  assert.equal(garenKit.skillState!(garen, 'W').active, false);
  const hp = garen.hp;
  applyDamage(room, enemy, garen, 100, 'magic', 'aa');
  near(hp - garen.hp, 100 * 100 / (100 + garen.stats.mr));

  garen.cooldowns.W = 0;
  assert.ok(executeCast(room, garen, 'W'));
  assert.ok(getMagicShield(garen) > 0);
  applyDamage(room, enemy, garen, 100_000, 'true', 'aa');
  assert.equal(garen.alive, false);
  near(getMagicShield(garen), 0);
  assert.equal(garenKit.skillState!(garen, 'W').active, false);
});

test('Garen E resolves exactly six impacts on nearby targets, nearest receives bonus', () => {
  const room = new GameRoom();
  const garen = join(room, 'garen');
  // Insert the farther target first to check geometry ordering.
  const second = join(room, 'vayne', 'red');
  const closest = join(room, 'vayne', 'red');
  const outside = join(room, 'vayne', 'red');
  second.x += E.params.radius - 10;
  closest.x += 48;
  outside.x += E.params.radius + outside.radius + 1;
  const hp = closest.hp;
  assert.ok(executeCast(room, garen, 'E'));
  assert.equal(garenKit.canAttack!(garen), false);
  const halfInterval = E.params.duration / E.params.tickCount / 2;
  garenKit.tick!(room, garen, halfInterval - 0.01);
  near(closest.hp, hp);
  garenKit.tick!(room, garen, 0.01);
  assert.equal(garen.heroState.spinTicks, 1);
  garenKit.tick!(room, garen, E.params.duration);
  const perHit = (E.params.dmgPerTick[0] + garen.stats.ad * E.params.adRatio) *
    (1 + garen.stats.skillAmpPct) * 100 / (100 + closest.stats.armor);
  near(hp - closest.hp, perHit * E.params.tickCount * (1 + E.params.nearestBonusPct));
  near(hp - second.hp, perHit * E.params.tickCount);
  near(outside.hp, hp);
  assert.equal(garenKit.canAttack!(garen), true);
  assert.equal(garenKit.skillState!(garen, 'E').active, false);
});

test('Garen E permits movement but blocks AA during spin; recast timing and death cancel pending hits', () => {
  const room = new GameRoom();
  const garen = join(room, 'garen');
  const enemy = join(room, 'vayne', 'red');
  enemy.x += 65;
  // An in-flight AA windup must be cancelled but its cooldown not reset.
  garen.aaCooldown = 0.2;
  garen.aaWindup = 0.1;
  garen.aaWindupTargetId = enemy.id;
  assert.ok(executeCast(room, garen, 'E'));
  near(garen.aaCooldown, 0.2);
  assert.equal(garen.aaWindup, 0);
  assert.equal(executeCast(room, garen, 'E'), false);
  const oldX = garen.x;
  room.handleMessage(garen.id, JSON.stringify({ type: 'move', x: oldX + 35, y: garen.y }));
  run(room, 0.2);
  assert.ok(garen.x > oldX);
  room.handleMessage(garen.id, JSON.stringify({ type: 'attack', targetId: enemy.id }));
  run(room, 0.4);
  assert.equal(garen.aaWindup, 0);
  assert.equal(garen.aaCooldown, 0);
  run(room, 0.2);
  const cd = garen.cooldowns.E;
  assert.ok(executeCast(room, garen, 'E'));
  near(garen.cooldowns.E, cd);
  assert.equal(garenKit.canAttack!(garen), true);

  garen.cooldowns.E = 0;
  assert.ok(executeCast(room, garen, 'E'));
  applyDamage(room, enemy, garen, 100_000, 'true', 'aa');
  assert.equal(garen.alive, false);
  assert.equal(garenKit.skillState!(garen, 'E').active, false);
  assert.equal(garen.heroState.spinRemaining??0, 0);
});

test('Garen R only selects enemy champions, consumes no cooldown out of range, then true-damage executes and stops E', () => {
  const room = new GameRoom();
  const garen = join(room, 'garen');
  const enemy = join(room, 'vi', 'red');
  const ally = join(room, 'vayne');
  const tower = room.structures.get('red_turret')!;
  spawnMinionWave(room);
  const minion = [...room.minions.values()].find(m => m.team === 'red')!;
  for (const id of [ally.id, tower.id, minion.id]) {
    assert.equal(executeCast(room, garen, 'R', 3000, LANE_Y, id), false);
    assert.equal(garen.pendingCast, null);
    assert.equal(garen.cooldowns.R, 0);
  }
  enemy.x = garen.x + R.params.range + enemy.radius + 1;
  assert.equal(executeCast(room, garen, 'R', enemy.x, enemy.y, enemy.id), false);
  assert.equal(garen.pendingCast?.targetId, enemy.id);
  assert.equal(garen.cooldowns.R, 0);
  enemy.x -= 1;
  enemy.hp = enemy.stats.maxHp * 0.65;
  const hp = enemy.hp;
  assert.ok(executeCast(room, garen, 'E'));
  assert.ok(executeCast(room, garen, 'R', enemy.x, enemy.y, enemy.id));
  near(hp - enemy.hp, R.params.damage[0] + (enemy.stats.maxHp - hp) * R.params.missingHpRatio[0]);
  assert.equal(garenKit.canAttack!(garen), true);
  assert.equal(garen.heroState.spinRemaining??0, 0);
  assert.ok(garen.cooldowns.R > 0);
});
