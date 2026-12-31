import config from './config/ashe.json' with { type: 'json' };
import { COMBAT_TUNING } from './champions.js';
import { applyCC, applyDamage } from './combat.js';
import type { HeroKit } from './heroKit.js';
import {
  addZone,
  beginCast,
  direction,
  enemiesInRadius,
  groundPoint,
  launchLine,
} from './heroRuntime.js';
import type { CombatUnit, GameRoomContext, PlayerEntity } from './types.js';

const P = config.skills.P.params;
const Q = config.skills.Q.params;
const W = config.skills.W.params;
const E = config.skills.E.params;
const R = config.skills.R.params;

const ICE = '#8cecff';
const FOCUS = 'asheFocus';
const FOCUS_TIMER = 'asheFocusTimer';
const FLURRY_TIMER = 'asheFlurryTimer';

function remaining(p: PlayerEntity, key: string): number {
  return p.heroState[key] ?? 0;
}

function frost(
  room: GameRoomContext,
  p: PlayerEntity,
  target: CombatUnit,
  slowPct = 0,
  duration = P.slowDuration,
  ownerLife=p.heroState,
): void {
  if (!target.alive || target.kind === 'structure') return;
  const levelSlow = P.slowPct + Math.max(0, p.level - 1) * P.slowPerLevel;
  if(p.alive&&p.heroState===ownerLife)p.heroMarks.set(target.id,room.time+duration);
  applyCC(room, target, 'slow', duration, Math.max(levelSlow, slowPct), p.id);
}

function castVolley(
  room: GameRoomContext,
  p: PlayerEntity,
  tx: number,
  ty: number,
  rIdx: number,
): void {
  const { angle } = direction(p, tx, ty);
  const ownerLife=p.heroState;
  const half = W.coneHalfAngleDeg * Math.PI / 180;
  const hit = new Set<string>();
  const damage = W.damage[rIdx] + p.stats.ad * W.adRatio;
  p.facing = angle;
  // Each projectile collides independently, but a target takes damage once per cast.
  for (let index = 0; index < W.arrowCount; index++) {
    const offset = W.arrowCount > 1
      ? -half + (2 * half * index) / (W.arrowCount - 1)
      : 0;
    const dir = angle + offset;
    launchLine(room, p, {
      tx: p.x + Math.cos(dir) * W.range,
      ty: p.y + Math.sin(dir) * W.range,
      range: W.range, aimDistance: Math.hypot(tx-p.x,ty-p.y),
      radius: W.corridorRadius,
      speed: W.missileSpeed,
      visual: 'ashe_w',
      maxHits: 1,
      onHit(target) {
        if (hit.has(target.id)) return;
        hit.add(target.id);
        applyDamage(room, p, target, damage, 'physical', 'skill');
        frost(room,p,target,W.slowPct,P.slowDuration,ownerLife);
      },
    });
  }
}

function scout(room: GameRoomContext, p: PlayerEntity, tx: number, ty: number): void {
  const point = groundPoint(room, p, tx, ty, E.range);
  const range = Math.hypot(point.x - p.x, point.y - p.y);
  p.facing = direction(p, point.x, point.y).angle;
  const reveal = (x: number, y: number) => {
    addZone(room, p, { x, y, radius: E.radius, duration: E.duration, visual: 'ashe_vision', reveal: true });
  };
  if (range <= Number.EPSILON) {
    reveal(point.x, point.y);
    return;
  }
  launchLine(room, p, {
    tx: point.x,
    ty: point.y,
    range,
    speed: E.missileSpeed,
    radius: E.corridorRadius,
    visual: 'ashe_e',
    revealRadius:E.radius,
    targetTeam: 'none',
    onEnd: reveal,
  });
}

function castCrystalArrow(
  room: GameRoomContext,
  p: PlayerEntity,
  tx: number,
  ty: number,
  rIdx: number,
): void {
  const ownerLife=p.heroState;
  p.facing = direction(p, tx, ty).angle;
  launchLine(room, p, {
    tx,
    ty,
    range: R.range,
    radius: R.corridorRadius,
    speed: R.missileSpeed,
    visual: 'ashe_r',
    maxHits: 1,
    championsOnly: true,
    onHit(target, traveled) {
      const fraction = Math.min(1, Math.max(0, traveled / R.range));
      const stun = R.minStun + (R.maxStun - R.minStun) * fraction;
      applyDamage(room, p, target, R.damage[rIdx], 'magic', 'skill');
      if (target.alive) applyCC(room, target, 'stun', stun, 0, p.id);
      // The blast originates at the struck champion, not at Ashe's location.
      const { x, y } = target;
      for (const other of enemiesInRadius(room, p, x, y, R.splashRadius)) {
        if (other.id === target.id) continue;
        applyDamage(room, p, other, R.damage[rIdx] * R.splashDamageRatio, 'magic', 'skill');
        frost(room,p,other,R.splashSlowPct,R.splashSlowDuration,ownerLife);
      }
      room.emitEffect({ kind: 'hero_area',visual:'ashe_r', x, y, radius: R.splashRadius, color: ICE });
    },
  });
}

export const asheKit: HeroKit = {
  reset(p) {
    p.heroState[FOCUS] = 0;
    p.heroState[FOCUS_TIMER] = 0;
    p.heroState[FLURRY_TIMER] = 0;
    p.heroMarks.clear();
  },

  tick(room, p, dt) {
    p.heroState[FLURRY_TIMER] = Math.max(0, remaining(p, FLURRY_TIMER) - dt);
    p.heroState[FOCUS_TIMER] = Math.max(0, remaining(p, FOCUS_TIMER) - dt);
    if (p.heroState[FOCUS_TIMER] <= 0) p.heroState[FOCUS] = 0;
    for (const [targetId, expiry] of p.heroMarks) {
      if (expiry <= room.time || !room.getUnit(targetId)?.alive) p.heroMarks.delete(targetId);
    }
  },

  modifyStats(p, stats) {
    if (remaining(p, FLURRY_TIMER) > 0 && p.ranks.Q > 0) {
      stats.as = Math.min(
        COMBAT_TUNING.maxAttackSpeed,
        stats.as * (1 + Q.attackSpeedBonusPct[p.ranks.Q - 1]),
      );
    }
  },

  onAttack(room, p, target) {
    const flurry = remaining(p, FLURRY_TIMER) > 0 && p.ranks.Q > 0;
    const base = p.stats.ad * (flurry ? Q.flurryDamageRatio[p.ranks.Q - 1] : 1);
    const origin = { x: p.x, y: p.y },ownerLife=p.heroState;
    const frostDamage=(t:CombatUnit)=>base*(t.kind!=='structure'&&p.heroState===ownerLife&&(p.heroMarks.get(t.id)??0)>room.time?1+P.frostDamageBonusPct:1);
    return {
      damage:frostDamage(target),
      resolveDamage:frostDamage,
      onHit(hitTarget,dealt) {
        // A flurry is one aggregate hit, preventing duplicated on-hit effects and CS.
        frost(room,p,hitTarget,0,P.slowDuration,ownerLife);
        if (flurry) {
          room.emitEffect({
            kind: 'hero_line',visual:'ashe_q',
            x: origin.x, y: origin.y, x2: hitTarget.x, y2: hitTarget.y,
            radius: config.basicAttack.projectile.empoweredRadius, color: ICE,
          });
        }
        if (!p.alive || p.heroState!==ownerLife || p.ranks.Q <= 0 ||
          (hitTarget.kind === 'structure' && (hitTarget.structureType !== 'turret' || dealt <= 0))
          || flurry || remaining(p, FLURRY_TIMER) > 0) return;
        p.heroState[FOCUS] = Math.min(Q.focusStacks, remaining(p, FOCUS) + 1);
        p.heroState[FOCUS_TIMER] = Q.focusDuration;
      },
    };
  },

  passive() {
    return { cd: 0, maxCd: 0, active: true };
  },

  skillState(p, skill) {
    if (skill !== 'Q') return {};
    const activeTimer = remaining(p, FLURRY_TIMER);
    return {
      charges: remaining(p, FOCUS),
      maxCharges: Q.focusStacks,
      active: activeTimer > 0,
      activeTimer,activeDuration:Q.duration,
    };
  },

  cast(room, p, skill, tx, ty, rIdx) {
    switch (skill) {
      case 'Q':
        if (remaining(p, FOCUS) < Q.focusStacks || remaining(p, FLURRY_TIMER) > 0
          || !beginCast(p, skill, Q.mana, Q.cd[rIdx])) return false;
        p.heroState[FOCUS] = 0;
        p.heroState[FOCUS_TIMER] = 0;
        p.heroState[FLURRY_TIMER] = Q.duration;
        return true;
      case 'W':
        if (!beginCast(p, skill, W.mana, W.cd[rIdx], W.castSeconds)) return false;
        castVolley(room, p, tx, ty, rIdx);
        return true;
      case 'E':
        if (!beginCast(p, skill, E.mana, E.cd[rIdx], E.castSeconds)) return false;
        scout(room, p, tx, ty);
        return true;
      case 'R':
        if (!beginCast(p, skill, R.mana, R.cd[rIdx], R.castSeconds)) return false;
        castCrystalArrow(room, p, tx, ty, rIdx);
        return true;
      default:
        return false;
    }
  },
};
