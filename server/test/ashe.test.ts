import {radialContact} from './projectileRayFixture.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { WebSocket } from 'ws';
import config from '../src/config/ashe.json' with { type: 'json' };
import { asheKit } from '../src/asheSkills.js';
import { GameRoom } from '../src/gameRoom.js';
import { spawnMinionWave } from '../src/roomWorld.js';
import { abilitySnapshot, hasScoutVision, updateAbilityRuntime } from '../src/heroRuntime.js';
import { BUSHES, DT } from '../src/constants.js';
import type { ChampionId } from '../src/champions.js';
import type { PlayerEntity } from '../src/types.js';

const P = config.skills.P.params;
const Q = config.skills.Q.params;
const W = config.skills.W.params;
const E = config.skills.E.params;
const R = config.skills.R.params;

function player(room: GameRoom, id: ChampionId, team: 'blue'|'red' = 'blue'): PlayerEntity {
  const ws = { readyState: 1, send() {} } as unknown as WebSocket;
  const pid = room.handleConnect(ws);
  room.handleMessage(pid, JSON.stringify({ type: 'join', username: id, championId: id, team }));
  const p = room.players.get(pid)!;
  assert.equal(p.championId, id);
  p.level = 6;
  p.ranks = { Q: 1, W: 1, E: 1, R: 1 };
  p.mp = 1000;
  p.x = 1400;
  p.y = 560;
  return p;
}

function drain(room: GameRoom, seconds: number): void {
  for (let i = 0; i < Math.ceil(seconds / DT); i++) {
    room.time += DT;
    updateAbilityRuntime(room, DT);
  }
}

const near = (actual: number, expected: number, tolerance = 0.001) =>
  assert.ok(Math.abs(actual - expected) <= tolerance, `${actual} != ${expected}`);

test('Ashe Frost Shot slows, bonus damage is scoped to her frost, focus requires four hits', () => {
  const room = new GameRoom();
  const p = player(room, 'ashe');
  const target = player(room, 'vayne', 'red');
  const other = player(room, 'vayne', 'red');
  const first = asheKit.onAttack!(room, p, target);
  assert.ok(first);
  near(first.damage!, p.stats.ad);
  first.onHit!(target);
  near(target.slowPct, P.slowPct + (p.level - 1) * P.slowPerLevel);
  near(target.slowRemaining, P.slowDuration);
  assert.equal(asheKit.skillState!(p, 'Q').charges, 1);
  const second = asheKit.onAttack!(room, p, target);
  assert.ok(second);
  near(second.damage!, p.stats.ad * (1 + P.frostDamageBonusPct));
  const fresh = asheKit.onAttack!(room, p, other);
  assert.ok(fresh);
  near(fresh.damage!, p.stats.ad);
  const initialMana = p.mp;
  assert.equal(asheKit.cast(room, p, 'Q', p.x, p.y, 0), false);
  near(p.mp, initialMana);

  for (let i = 1; i < Q.focusStacks; i++) asheKit.onAttack!(room, p, target)?.onHit?.(target);
  assert.equal(asheKit.skillState!(p, 'Q').charges, Q.focusStacks);
  const beforeAs = p.stats.as;
  assert.ok(asheKit.cast(room, p, 'Q', p.x, p.y, 0));
  assert.equal(asheKit.skillState!(p, 'Q').charges, 0);
  assert.equal(asheKit.skillState!(p, 'Q').active, true);
  const stats = { ...p.stats };
  asheKit.modifyStats!(p, stats);
  near(stats.as, beforeAs * (1 + Q.attackSpeedBonusPct[0]));
  const empowered = asheKit.onAttack!(room, p, target);
  assert.ok(empowered);
  near(empowered.damage!, p.stats.ad * (1 + P.frostDamageBonusPct) * Q.flurryDamageRatio[0]);
  empowered.onHit!(target);
  assert.equal(asheKit.skillState!(p, 'Q').charges, 0);
  asheKit.tick!(room, p, Q.duration + .01);
  assert.equal(asheKit.skillState!(p, 'Q').active, false);
  asheKit.onAttack!(room, p, target)?.onHit?.(target);
  assert.equal(asheKit.skillState!(p, 'Q').charges, 1);
  asheKit.tick!(room, p, Q.focusDuration + .01);
  assert.equal(asheKit.skillState!(p, 'Q').charges, 0);
});

test('Ashe W projectiles block independently and cannot multi-hit one target', () => {
  const room = new GameRoom();
  const p = player(room, 'ashe');
  const nearTarget = player(room, 'vayne', 'red');
  const farTarget = player(room, 'vayne', 'red');
  nearTarget.x = p.x + 60;
  farTarget.x = p.x + 350;
  const hp = nearTarget.hp;
  const farHp = farTarget.hp;
  const expected = (W.damage[0] + p.stats.ad * W.adRatio) * (1+p.stats.skillAmpPct) * 100/(100 + nearTarget.stats.armor);
  assert.ok(asheKit.cast(room, p, 'W', p.x + W.range, p.y, 0));
  // Mutating attack at launch cannot retroactively modify the flying volley.
  p.stats.ad += 100;
  drain(room, W.range / W.missileSpeed + .1);
  near(nearTarget.hp, hp - expected);
  near(nearTarget.slowPct, W.slowPct);
  near(farTarget.hp, farHp);
});

test('Ashe E reveals the landing zone after flight, only for allied team and for configured duration', () => {
  const room = new GameRoom();
  const p = player(room, 'ashe');
  const target = player(room, 'vayne', 'red');
  const bush = BUSHES[0];
  target.x = bush.x + bush.w / 2;
  target.y = bush.y + bush.h / 2;
  const hp = target.hp;
  assert.ok(asheKit.cast(room, p, 'E', target.x, target.y, 0));
  assert.equal(hasScoutVision(room, target, 'blue'), false);
  drain(room, Math.hypot(target.x-p.x,target.y-p.y) / E.missileSpeed + .1);
  assert.equal(hasScoutVision(room, target, 'blue'), true);
  assert.equal(hasScoutVision(room, target, 'red'), false);
  near(target.hp, hp);
  drain(room, E.duration);
  assert.equal(hasScoutVision(room, target, 'blue'), false);
});

test('Ashe R ignores minions, hits the first champion, scales stun by travel and splashes nearby enemies', () => {
  const room = new GameRoom();
  const p = player(room, 'ashe');
  const first = player(room, 'vayne', 'red');
  const splash = player(room, 'vayne', 'red');
  const behind = player(room, 'vayne', 'red');
  first.x = p.x + 600;
  splash.x = first.x;
  splash.y = first.y + 85;
  behind.x = p.x + 1000;
  spawnMinionWave(room);
  const minion = [...room.minions.values()].find(m => m.team === 'red')!;
  minion.x = p.x + 100;
  minion.y = p.y;
  const hp = first.hp;
  const splashHp = splash.hp;
  const minionHp = minion.hp;
  const behindHp = behind.hp;
  assert.ok(asheKit.cast(room, p, 'R', p.x + R.range, p.y, 0));
  const shot=abilitySnapshot(room,p.team).projectiles.find(q=>q.visual==='ashe_r')!;
  const travel=radialContact(shot,p,first);
  drain(room, R.range / R.missileSpeed + .1);
  near(first.ccHardRemaining, R.minStun + (R.maxStun - R.minStun) * travel/R.range);
  assert.equal(first.ccHardType, 'stun');
  near(first.hp, hp - R.damage[0] * (1+p.stats.skillAmpPct) * 100/(100 + first.stats.mr));
  near(splash.hp, splashHp - R.damage[0] * R.splashDamageRatio * (1+p.stats.skillAmpPct) * 100/(100+splash.stats.mr));
  near(splash.slowPct, R.splashSlowPct);
  near(minion.hp, minionHp);
  near(behind.hp, behindHp);
});

test('GameRoom dispatches real Ashe attacks and Q activation without resetting AA', () => {
  const room = new GameRoom();
  const p = player(room, 'ashe');
  const target = player(room, 'vayne', 'red');
  // Stay clear of towers and the initial minion wave.
  p.x = 3000;
  p.y = 560;
  target.x = p.x + 150;
  target.y = p.y;
  const initialHp = target.hp;
  room.handleMessage(p.id, JSON.stringify({ type: 'attack', targetId: target.id }));
  for (let i=0; i<Math.ceil(10/DT); i++) {
    room.step(DT);
    if ((asheKit.skillState!(p, 'Q').charges ?? 0) >= Q.focusStacks) break;
  }
  assert.equal(asheKit.skillState!(p, 'Q').charges, Q.focusStacks);
  assert.ok(target.hp < initialHp && target.alive);
  assert.ok(target.slowRemaining > 0);
  const aaCooldown = p.aaCooldown;
  const attackSpeed = p.stats.as;
  room.handleMessage(p.id, JSON.stringify({ type: 'cast', skill: 'Q', targetX:p.x, targetY:p.y }));
  assert.equal(asheKit.skillState!(p, 'Q').active, true);
  assert.equal(p.aaCooldown, aaCooldown);
  room.step(DT);
  assert.ok(p.stats.as > attackSpeed);
});

test('Ashe real turret projectiles grant Q focus only on damaging hits; Q keeps five seconds',()=>{
  const room=new GameRoom(),p=player(room,'ashe');
  const tower=[...room.structures.values()].find(t=>t.team==='red'&&t.structureType==='turret'&&!t.protectedBy.length)!;
  p.x=tower.x-p.stats.range-tower.radius+15;p.y=tower.y;p.hp=10000;
  const hp=tower.hp;
  room.handleMessage(p.id,JSON.stringify({type:'attack',targetId:tower.id}));
  for(let i=0;i<Math.ceil(10/DT)&&asheKit.skillState!(p,'Q').charges!==Q.focusStacks;i++)room.step(DT);
  assert.ok(tower.hp<hp);
  assert.equal(asheKit.skillState!(p,'Q').charges,Q.focusStacks);
  assert.ok(asheKit.cast(room,p,'Q',p.x,p.y,0));
  assert.equal(asheKit.skillState!(p,'Q').activeTimer,5);
  asheKit.onAttack!(room,p,tower)?.onHit?.(tower,100);
  assert.equal(asheKit.skillState!(p,'Q').charges,0);
  asheKit.tick!(room,p,5.01);
  asheKit.onAttack!(room,p,tower)?.onHit?.(tower,0);
  assert.equal(asheKit.skillState!(p,'Q').charges,0);
  asheKit.onAttack!(room,p,tower)?.onHit?.(tower,20);
  assert.equal(asheKit.skillState!(p,'Q').charges,1);
});
