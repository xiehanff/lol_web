import {setInstantArtCast} from './instantArtCast.js';
import config from './config/ahri.json' with { type: 'json' };
import { applyDamage, applyHeal } from './combat.js';
import type { HeroKit } from './heroKit.js';
import {
  applyCharm,
  beginCast,
  dashToPoint,
  direction,
  enemiesInRadius,
  launchHoming,
  launchLine,
} from './heroRuntime.js';
import { sweepTerrain } from './physics.js';
import type { CombatUnit, GameRoomContext, PlayerEntity } from './types.js';

const P = config.skills.P.params;
const Q = config.skills.Q.params;
const W = config.skills.W.params;
const E = config.skills.E.params;
const R = config.skills.R.params;
const SPIRIT = '#9eeaff';

const PASSIVE_STACKS = 'ahriEssenceStacks';
const W_TIMER = 'ahriWTimer';
const W_SPEED = 'ahriWSpeedTimer';
const W_COUNT = 'ahriWOrbs';
const W_INTERVAL = 'ahriWNext';
const W_RANK = 'ahriWRank';
const W_HIT_PREFIX = 'ahriWHit:';
const R_TIMER = 'ahriRWindow';
const R_COUNT = 'ahriRCharges';
const R_DELAY = 'ahriRRecastDelay';
const R_BONUS = 'ahriRBonusUsed';
const R_CD = 'ahriRBaseCd';

function state(p: PlayerEntity, key: string): number {
  return p.heroState[key] ?? 0;
}

function countDown(p: PlayerEntity, key: string, dt: number): number {
  const remaining = Math.max(0, state(p, key) - dt);
  p.heroState[key] = remaining;
  return remaining;
}

function clearFoxfire(p: PlayerEntity): void {
  p.heroState[W_COUNT] = 0;
  p.heroState[W_TIMER] = 0;
  p.heroState[W_INTERVAL] = 0;
  for (const key of Object.keys(p.heroState)) {
    if (key.startsWith(W_HIT_PREFIX)) delete p.heroState[key];
  }
}

function clearUltimate(p: PlayerEntity): void {
  p.heroState[R_TIMER] = 0;
  p.heroState[R_COUNT] = 0;
  p.heroState[R_DELAY] = 0;
  p.heroState[R_BONUS] = 0;
  p.heroState[R_CD] = 0;
}

function validTargets(room: GameRoomContext, p: PlayerEntity, radius: number): CombatUnit[] {
  return enemiesInRadius(room, p, p.x, p.y, radius).filter(target =>
    target.kind !== 'player' || room.isEnemyVisibleToTeam(target, p.team));
}

function sortTargets(
  room: GameRoomContext,
  p: PlayerEntity,
  radius: number,
  prioritizeCharm: boolean,
): CombatUnit[] {
  const markedId = prioritizeCharm && p.heroTarget &&
    (p.heroMarks.get(p.heroTarget) ?? 0) > room.time ? p.heroTarget : undefined;
  const priority = (t: CombatUnit) => t.id === markedId ? 0 : t.kind === 'player' ? 1 : 2;
  const distance = (t: CombatUnit) => Math.hypot(t.x - p.x, t.y - p.y);
  return validTargets(room, p, radius).sort((a, b) =>
    priority(a) - priority(b) || distance(a) - distance(b) || a.id.localeCompare(b.id));
}

function castOrb(room: GameRoomContext, p: PlayerEntity, tx: number, ty: number, rIdx: number): void {
  const aim = direction(p, tx, ty);
  const damage = Q.damage[rIdx];
  p.facing = aim.angle;
  launchLine(room, p, {
    tx: p.x + aim.dx * Q.range,
    ty: p.y + aim.dy * Q.range,
    range: Q.range,aimDistance:Math.hypot(tx-p.x,ty-p.y),
    radius: Q.corridorRadius,
    speed: Q.missileSpeed,
    visual: 'ahri_q_out',
    onHit(target) { applyDamage(room, p, target, damage, 'magic', 'skill'); },
    onEnd(x, y, source) {
      // A new projectile owns a separate hit set, so one target can take
      // exactly one hit on each leg. Aim at Ahri's position at turnaround.
      const range = Math.min(Q.returnMaxRange, Math.hypot(p.x - x, p.y - y));
      if (range <= Number.EPSILON) return;
      launchLine(room, p, {
        tx: p.x, ty: p.y,
        startX: x, startY: y,returnFrom:source,
        range,
        radius: Q.corridorRadius,
        speed: Q.returnSpeed,
        visual: 'ahri_q_return',
        onHit(target) { applyDamage(room, p, target, damage, 'true', 'skill'); },
      });
    },
  });
}

function fireFoxfire(room: GameRoomContext, p: PlayerEntity): void {
  if (state(p, W_COUNT) <= 0 || state(p, W_TIMER) <= 0 || state(p, W_INTERVAL) > 0) return;
  const target = sortTargets(room, p, W.range, true)[0];
  if (!target) return;
  const key = W_HIT_PREFIX + target.id;
  const repeated = state(p, key) > 0;
  p.heroState[key] = state(p, key) + 1;
  const rank = state(p, W_RANK);
  launchHoming(room, p, target, {
    speed: W.missileSpeed,
    radius: W.missileRadius,
    visual: 'ahri_w',
    damage: W.damage[rank] * (repeated ? W.repeatDamageRatio : 1),
    dmgType: 'magic',
  });
  p.heroState[W_COUNT] = state(p, W_COUNT) - 1;
  p.heroState[W_INTERVAL] = W.fireInterval;
  if (state(p, W_COUNT) <= 0) clearFoxfire(p);
}

function castCharm(room: GameRoomContext, p: PlayerEntity, tx: number, ty: number, rIdx: number): void {
  const ownerLife=p.heroState;
  p.facing = direction(p, tx, ty).angle;
  launchLine(room, p, {
    tx, ty,
    range: E.range,
    radius: E.corridorRadius,
    speed: E.missileSpeed,
    visual: 'ahri_e',
    maxHits: 1,
    onHit(target) {
      applyDamage(room, p, target, E.damage[rIdx], 'magic', 'skill');
      const duration = E.charmDuration[rIdx];
      if (target.alive && target.kind !== 'structure'
        && applyCharm(room, p, target, duration, E.charmSpeedPct)
        && target.charm?.sourceId === p.id&&p.alive&&p.heroState===ownerLife) {
        p.heroTarget = target.id;
        p.heroMarks.set(target.id, room.time + target.charm.remaining);
      }
    },
  });
}

function fireSpiritBolts(room: GameRoomContext, p: PlayerEntity, rIdx: number): void {
  if (!p.alive) return;
  room.emitEffect({ kind: 'hero_area',visual:'ahri_r', x: p.x, y: p.y, radius: R.radius, color: SPIRIT });
  for (const target of sortTargets(room, p, R.radius, false).slice(0, R.maxTargets)) {
    launchHoming(room, p, target, {
      speed: R.missileSpeed,
      radius: R.missileRadius,
      visual: 'ahri_r',
      damage: R.damage[rIdx],
      dmgType: 'magic',
    });
  }
}

function castRush(room: GameRoomContext, p: PlayerEntity, tx: number, ty: number, rIdx: number): boolean {
  // Both first cast and recasts must remain subject to shared CC and dash restrictions.
  if (!p.alive || p.dash || p.rootRemaining > 0 || p.silenceRemaining > 0
    || p.ccHardRemaining > 0 || p.charm) return false;
  const aim = direction(p, tx, ty);
  const desired = Math.min(R.range, Math.hypot(tx - p.x, ty - p.y));
  // Preflight the shared swept collision check before consuming resources.
  const distance = sweepTerrain(room, p.x, p.y, aim.dx, aim.dy, desired, p.radius);
  if (distance <= .001) return false;
  const recast = state(p, R_TIMER) > 0;
  const oldCount = state(p, R_COUNT);
  const oldDelay = state(p, R_DELAY);

  if (recast) {
    if (oldCount <= 0 || oldDelay > 0) return false;
    p.heroState[R_COUNT] = oldCount - 1;
  } else {
    // Hold base cooldown during the window; this also preserves cooldown if
    // Ahri dies before the window ends and hero-specific state resets.
    if (!beginCast(p, 'R', R.mana, R.cd[rIdx])) return false;
    p.heroState[R_TIMER] = R.windowDuration;
    p.heroState[R_COUNT] = R.charges - 1;
    p.heroState[R_BONUS] = 0;
    p.heroState[R_CD] = R.cd[rIdx];
  }
  p.heroState[R_DELAY] = R.recastDelay;

  // If shared movement rejects the dash start, rollback this cast transaction.
  const started = dashToPoint(room, p, p.x + aim.dx * distance, p.y + aim.dy * distance, distance, R.dashSpeed,
    () => fireSpiritBolts(room, p, rIdx));
  if (!started) {
    if (recast) {
      p.heroState[R_COUNT] = oldCount;
      p.heroState[R_DELAY] = oldDelay;
    } else {
      p.mp += R.mana;
      p.cooldowns.R = 0;
      clearUltimate(p);
    }
  }
  return started;
}

function qualifyingTakedown(room: GameRoomContext, p: PlayerEntity, victim: PlayerEntity): boolean {
  const damageAt = p.recentVictimsDamaged.get(victim.id);
  return p.alive && victim.team !== p.team && damageAt !== undefined
    && room.time >= damageAt && room.time - damageAt <= P.takedownWindow;
}

export const ahriKit: HeroKit = {
  reset(p) {
    p.heroState[PASSIVE_STACKS] = 0;
    p.heroState[W_SPEED] = 0;
    clearFoxfire(p);
    clearUltimate(p);
    p.heroMarks.clear();
    p.heroTarget = undefined;
  },

  onMinionKill(room, p, victim) {
    if (!p.alive || victim.team === p.team || victim.summon) return;
    const stacks = state(p, PASSIVE_STACKS) + 1;
    if (stacks >= P.minionStacks) {
      p.heroState[PASSIVE_STACKS] = stacks - P.minionStacks;
      const before=p.hp;
      applyHeal(room, p, P.minionBaseHeal + p.stats.maxHp * P.minionHealMaxHpRatio);
      if(p.hp>before)room.emitEffect({kind:'hero_area',visual:'ahri_p',x:p.x,y:p.y,radius:p.radius,color:'#c3ffe1'},{subjectId:p.id});
    } else {
      p.heroState[PASSIVE_STACKS] = stacks;
    }
  },

  onTakedown(room, p, victim, _event) {
    if (!qualifyingTakedown(room, p, victim)) return;
    const before=p.hp;
    applyHeal(room, p, P.takedownBaseHeal + p.stats.maxHp * P.takedownHealMaxHpRatio);
    if(p.hp>before)room.emitEffect({kind:'hero_area',visual:'ahri_p',x:p.x,y:p.y,radius:p.radius,color:'#c3ffe1'},{subjectId:p.id});
    if (state(p, R_TIMER) <= 0 || state(p, R_COUNT) >= R.charges) return;
    const bonus = Math.min(
      R.bonusChargesPerTakedown,
      R.maxBonusCharges - state(p, R_BONUS),
      R.charges - state(p, R_COUNT),
    );
    if (bonus <= 0) return;
    p.heroState[R_COUNT] = state(p, R_COUNT) + bonus;
    p.heroState[R_BONUS] = state(p, R_BONUS) + bonus;
    p.heroState[R_TIMER] = Math.min(R.windowDuration, state(p, R_TIMER) + R.takedownExtend);
  },

  tick(room, p, dt) {
    countDown(p, W_SPEED, dt);
    if (state(p, W_TIMER) > 0) {
      countDown(p, W_INTERVAL, dt);
      if (countDown(p, W_TIMER, dt) > 0) fireFoxfire(room, p);
      else clearFoxfire(p);
    }

    if (state(p, R_TIMER) > 0) {
      countDown(p, R_DELAY, dt);
      p.cooldowns.R = Math.max(p.cooldowns.R, state(p, R_CD));
      if (countDown(p, R_TIMER, dt) <= 0) clearUltimate(p);
    }

    for (const [id, expiry] of p.heroMarks) {
      if (expiry <= room.time || !room.getUnit(id)?.alive) {
        p.heroMarks.delete(id);
        if (p.heroTarget === id) p.heroTarget = undefined;
      }
    }
  },

  modifyStats(p, stats) {
    if (state(p, W_SPEED) > 0) stats.ms *= 1 + W.moveSpeedBonusPct;
  },

  passive(p) {
    return { cd: 0, maxCd: 0, active: true,
      stacks: state(p, PASSIVE_STACKS), maxStacks: P.minionStacks };
  },

  skillState(p, skill) {
    if (skill === 'W' && Math.max(state(p, W_TIMER), state(p, W_SPEED)) > 0) {
      return { active: true, activeTimer: Math.max(state(p, W_TIMER), state(p, W_SPEED)), activeDuration:Math.max(W.orbDuration,W.moveSpeedDuration), charges: state(p, W_COUNT),
        maxCharges: W.orbCount };
    }
    if (skill === 'R' && state(p, R_TIMER) > 0) {
      return { active: true, activeTimer: state(p, R_TIMER), activeDuration:R.windowDuration, charges: state(p, R_COUNT),
        maxCharges: R.charges, cd: state(p, R_DELAY), manaCost: 0, waitingConsume: true };
    }
    return {};
  },

  cast(room, p, skill, tx, ty, rIdx) {
    switch (skill) {
      case 'Q':
        if (!beginCast(p, skill, Q.mana[rIdx], Q.cd[rIdx], Q.castSeconds)) return false;
        castOrb(room, p, tx, ty, rIdx);
        return true;
      case 'W':
        if (!beginCast(p, skill, W.mana, W.cd[rIdx])) return false;
        setInstantArtCast(room,p,'W');
        clearFoxfire(p);
        p.heroState[W_SPEED] = W.moveSpeedDuration;
        p.heroState[W_TIMER] = W.orbDuration;
        p.heroState[W_COUNT] = W.orbCount;
        p.heroState[W_RANK] = rIdx;
        fireFoxfire(room, p);
        return true;
      case 'E':
        if (!beginCast(p, skill, E.mana, E.cd[rIdx], E.castSeconds)) return false;
        castCharm(room, p, tx, ty, rIdx);
        return true;
      case 'R':
        return castRush(room, p, tx, ty, rIdx);
      default:
        return false;
    }
  },
};
