import {setInstantArtCast} from './instantArtCast.js';
import config from './config/annie.json' with { type: 'json' };
import type { HeroKit } from './heroKit.js';
import {
  addShield,
  beginCast,
  coneTargets,
  direction,
  enemiesInRadius,
  enemyTarget,
  groundPoint,
  launchHoming,
  summonTibbers,
} from './heroRuntime.js';
import { applyCC, applyDamage } from './combat.js';
import type { CombatUnit, GameRoomContext, PlayerEntity } from './types.js';

const P = config.skills.P.params;
const Q = config.skills.Q.params;
const W = config.skills.W.params;
const E = config.skills.E.params;
const R = config.skills.R.params;

function stacks(p: PlayerEntity): number {
  return p.heroState.annieStacks ?? P.maxStacks;
}

/** Snapshot the stun at cast time. A miss still consumes a fully charged offensive spell. */
function charge(p: PlayerEntity, offensive: boolean): boolean {
  const current = stacks(p);
  if (offensive && current >= P.maxStacks) {
    p.heroState.annieStacks = 0;
    return true;
  }
  p.heroState.annieStacks = Math.min(P.maxStacks, current + 1);
  return false;
}

function damageAndStun(room: GameRoomContext, p: PlayerEntity, target: CombatUnit, damage: number, empowered: boolean): void {
  if (target.kind === 'structure' || !target.alive || target.team === p.team) return;
  applyDamage(room, p, target, damage, 'magic', 'skill');
  if (empowered && target.alive) applyCC(room, target, 'stun', P.stunDuration, 0, p.id);
}

function chooseShieldTarget(room: GameRoomContext, p: PlayerEntity, targetId?: string): PlayerEntity | null {
  const unit = targetId ? room.getUnit(targetId) : null;
  if (!unit || unit.kind !== 'player' || unit.team !== p.team || !unit.alive) return p;
  if (Math.hypot(unit.x - p.x, unit.y - p.y) > E.range + unit.radius) return null;
  return unit;
}

export const annieKit: HeroKit = {
  reset(p) {
    p.heroState.annieStacks = P.maxStacks;
  },

  passive(p) {
    const count = stacks(p);
    return { cd: 0, maxCd: 0, active: count === P.maxStacks, stacks: count, maxStacks: P.maxStacks };
  },

  cast(room, p, skill, tx, ty, rank, targetId) {
    if (skill === 'Q') {
      if (p.cooldowns.Q > 0 || p.mp < Q.mana[rank]) return false;
      const target = enemyTarget(room, p, targetId, Q.range, skill);
      if (!target || !beginCast(p, skill, Q.mana[rank], Q.cd, Q.castSeconds)) return false;

      p.facing = direction(p, target.x, target.y).angle;
      const empowered = charge(p, true);
      launchHoming(room, p, target, {
        speed: Q.missileSpeed,
        radius: Q.missileRadius,
        visual: 'annie_q',
        damage: Q.dmg[rank],
        dmgType: 'magic',
        onHit(hit) {
          if (!hit.alive) {
            p.mp = Math.min(p.stats.maxMp, p.mp + Q.mana[rank] * Q.killRefundPct);
            p.cooldowns.Q = Math.max(0, p.cooldowns.Q - Q.cd * Q.killCdRefundPct);
          } else if (empowered) {
            applyCC(room, hit, 'stun', P.stunDuration, 0, p.id);
          }
        },
      });
      return true;
    }

    if (skill === 'W') {
      if (!beginCast(p, skill, W.mana[rank], W.cd[rank], W.castSeconds)) return false;
      const aim = direction(p, tx, ty);
      p.facing = aim.angle;
      const half = W.coneHalfAngleDeg * Math.PI / 180;
      const empowered = charge(p, true);
      room.emitEffect({ kind: 'hero_cone',visual:'annie_w', x: p.x, y: p.y, radius: W.range, angle: aim.angle, halfAngle: half, color: '#ff7a2a' });
      for (const target of coneTargets(room, p, tx, ty, W.range, half)) {
        damageAndStun(room, p, target, W.dmg[rank], empowered);
      }
      return true;
    }

    if (skill === 'E') {
      const target = chooseShieldTarget(room, p, targetId);
      if (!target || !beginCast(p, skill, E.mana[rank], E.cd[rank])) return false;
      setInstantArtCast(room,p,'E',target);
      charge(p, false);
      addShield(target, E.shield[rank], E.shieldDuration, { sourceId: p.id, ratio: E.reflectRatio });
      if (target.hasteRemaining <= 0 || E.hastePct[rank] >= target.hastePct) {
        target.hastePct = E.hastePct[rank];
        target.hasteRemaining = E.hasteDuration;
      }
      room.emitEffect({ kind: 'hero_area',visual:'annie_q', x: target.x, y: target.y, radius: target.radius, color: '#ffac44' },{subjectId:target.id});
      return true;
    }

    if (skill === 'R') {
      const pos = groundPoint(room, p, tx, ty, R.range);
      if (!beginCast(p, skill, R.mana, R.cd[rank], R.castSeconds)) return false;
      p.facing = direction(p, tx, ty).angle;
      const empowered = charge(p, true);
      room.emitEffect({ kind: 'hero_area',visual:'annie_r', x: pos.x, y: pos.y, radius: R.radius, color: '#ff572b' });
      for (const enemy of enemiesInRadius(room, p, pos.x, pos.y, R.radius)) {
        damageAndStun(room, p, enemy, R.dmg[rank], empowered);
      }
      summonTibbers(room, p, {
        ...pos,
        duration: R.summonDuration,
        hp: R.summonHp[rank],
        radius: R.summonRadius,
        ad: R.summonAd[rank],
        armor: R.summonArmor,
        mr: R.summonMr,
        range: R.summonRange,
        as: R.summonAs,
        ms: R.summonMs,
        auraRadius: R.auraRadius,
        auraDps: R.auraDps[rank],
      });
      return true;
    }
    return false;
  },
};
