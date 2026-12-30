import {clearSlows} from './timedEffects.js';
import hero from './config/garen.json' with { type: 'json' };
import type { HeroKit } from './heroKit.js';
import {withSkillFollow} from './skillFollow.js';
import { addMagicShield, beginCast, direction, enemiesInRadius, enemyTarget } from './heroRuntime.js';
import { applyCC, applyDamage, resetBasicAttack } from './combat.js';
import type { GameRoomContext, PlayerEntity } from './types.js';

const P = hero.skills.P.params;
const Q = hero.skills.Q.params;
const W = hero.skills.W.params;
const E = hero.skills.E.params;
const R = hero.skills.R.params;

const state = (p: PlayerEntity, key: string): number => p.heroState[key] ?? 0;
const fade = (value: number, dt: number): number => Math.max(0, value - dt);

function stopSpin(p: PlayerEntity): void {
  p.heroState.spinRemaining = 0;
  p.heroState.spinNext = 0;
  p.heroState.spinTicks = 0;
}

// Starting E cancels an unlanded normal strike; it does not reset attack
// cooldown. Q is the only ability in this kit that intentionally resets AA.
function cancelWindup(p: PlayerEntity): void {
  p.aaWindup = 0;
  p.aaWindupTargetId = null;
  p.aaEmpoweredSnapshot = false;
  if (p.anim === 'attack') {
    p.anim = 'idle';
    p.animTimer = 0;
  }
}

function spinHit(room: GameRoomContext, p: PlayerEntity): void {
  const rank = state(p, 'spinRank');
  const targets = enemiesInRadius(room, p, p.x, p.y, E.radius)
    .filter(t => t.alive && t.kind !== 'structure');
  const gap = (t: typeof targets[number]): number => Math.hypot(t.x - p.x, t.y - p.y) - t.radius;
  // Resolve the nearest target deterministically, independent of insertion
  // order; ties preserve predictable damage under the server's fixed tick.
  targets.sort((a, b) => gap(a) - gap(b) || a.id.localeCompare(b.id));
  const base = E.dmgPerTick[rank] + p.stats.ad * E.adRatio;
  for (const [index, t] of targets.entries()) {
    const damage = index === 0 ? base * (1 + E.nearestBonusPct) : base;
    applyDamage(room, p, t, damage, 'physical', 'skill');
  }
  room.emitEffect({ kind: 'hero_area',visual:'garen_e', x: p.x, y: p.y, radius: E.radius, color: p.themeColor.light });
}

export const garenKit: HeroKit = {
  reset(p) {
    p.heroState = {};
    p.heroMarks.clear();
  },

  cast(room, p, skill, _tx, _ty, i, targetId) {
    switch (skill) {
      case 'Q':
        if (state(p, 'qEmpower') > 0 || !beginCast(p, skill, Q.mana, Q.cd[i])) return false;
        // Cleanses only current movement slow, not hard CC or future slows.
        clearSlows(p);
        p.heroState.qSpeed = Q.speedDuration[i];
        p.heroState.qEmpower = Q.empowerDuration;
        p.heroState.qRank = i;
        resetBasicAttack(p);
        room.emitEffect({ kind: 'hero_area',visual:'garen_q', x: p.x, y: p.y, radius: p.radius, color: '#fcd34d' },{subjectId:p.id});
        return true;

      case 'W':
        if (!beginCast(p, skill, W.mana, W.cd[i])) return false;
        p.heroState.courage = W.duration;
        p.heroState.tenacity = W.tenacityDuration;
        p.heroState.wRank = i;
        addMagicShield(p, W.magicShield[i] + p.stats.maxHp * W.magicShieldMaxHpPct, W.duration, p.id);
        room.emitEffect({ kind: 'hero_area',visual:'garen_w', x: p.x, y: p.y, radius: p.radius, color: '#93c5fd' },{subjectId:p.id});
        return true;

      case 'E': {
        const remaining = state(p, 'spinRemaining');
        if (remaining > 0) {
          if (E.duration - remaining < E.cancelAfter - 1e-9) return false;
          // Recast stops damage immediately and never restarts cooldown.
          stopSpin(p);
          return true;
        }
        if (!beginCast(p, skill, E.mana, E.cd[i])) return false;
        cancelWindup(p);
        p.heroState.spinRemaining = E.duration;
        p.heroState.spinNext = E.duration / E.tickCount / 2;
        p.heroState.spinTicks = 0;
        p.heroState.spinRank = i;
        return true;
      }

      case 'R': {
        // Never queue an execute against minions, buildings or allies.
        if (p.cooldowns.R > 0) return false;
        const requested = targetId ? room.getUnit(targetId) : null;
        if (requested?.kind !== 'player') return false;
        const target = enemyTarget(room, p, targetId, R.range, skill);
        if (target?.kind !== 'player' || !beginCast(p, skill, R.mana, R.cd[i], R.castSeconds)) return false;
        stopSpin(p);
        p.facing = direction(p, target.x, target.y).angle;
        const missing = Math.max(0, target.stats.maxHp - target.hp);
        room.emitEffect({ kind: 'hero_area',visual:'garen_r', x: target.x, y: target.y, radius: target.radius, color: '#fcd34d' });
        applyDamage(room, p, target, R.damage[i] + missing * R.missingHpRatio[i], 'true', 'skill');
        return true;
      }
      default:
        return false;
    }
  },

  tick(room, p, dt) {
    const lock = state(p, 'passiveLock');
    p.heroState.passiveLock = fade(lock, dt);
    const regenTime = Math.max(0, dt - lock);
    if (regenTime > 0 && p.alive) {
      const lvProgress = Math.min(1, Math.max(0, (p.level - 1) / (P.levelCap - 1)));
      const rate = P.regenPctPerSecondMin + (P.regenPctPerSecondMax - P.regenPctPerSecondMin) * lvProgress;
      // Accumulate exact health each tick without flooding the UI with tiny
      // healing-text events. The server snapshot publishes the HP change.
      p.hp = Math.min(p.stats.maxHp, p.hp + p.stats.maxHp * rate * regenTime);
    }

    p.heroState.qSpeed = fade(state(p, 'qSpeed'), dt);
    p.heroState.qEmpower = fade(state(p, 'qEmpower'), dt);
    p.heroState.courage = fade(state(p, 'courage'), dt);
    p.heroState.tenacity = fade(state(p, 'tenacity'), dt);

    const remaining = state(p, 'spinRemaining');
    if (remaining <= 0) return;

    let elapsed = Math.min(dt, remaining);
    let next = state(p, 'spinNext');
    const interval = E.duration / E.tickCount;
    // Fixed schedule: six evenly spaced impacts centered in each interval.
    // If a delayed game tick spans multiple impacts, resolve exactly each
    // scheduled hit, never more than configured or outside the duration.
    while (p.heroState.spinTicks < E.tickCount && next <= elapsed + 1e-9 && p.alive) {
      elapsed = Math.max(0, elapsed - next);
      p.heroState.spinTicks += 1;
      withSkillFollow(p,'E',()=>spinHit(room,p));
      next = interval;
    }
    p.heroState.spinNext = fade(next, elapsed);
    p.heroState.spinRemaining = fade(remaining, dt);
    if (!p.alive || p.heroState.spinRemaining <= 1e-9) stopSpin(p);
  },

  modifyStats(p, stats) {
    if (state(p, 'qSpeed') > 0) stats.ms *= 1 + Q.speedPct;
    if (state(p, 'qEmpower') > 0) stats.range += Q.bonusRange;
  },

  canAttack(p) {
    return state(p, 'spinRemaining') <= 0;
  },

  onAttack(room, p) {
    if (state(p, 'qEmpower') <= 0 || p.ranks.Q <= 0) return;
    const rank = state(p, 'qRank');
    p.heroState.qEmpower = 0;
    return {
      damage: p.stats.ad + Q.bonusDmg[rank] + p.stats.ad * Q.adRatio,
      onHit(target) {
        if (target.alive && target.kind === 'player') {
          applyCC(room, target, 'silence', Q.silenceDuration, 0, p.id);
          room.emitEffect({ kind: 'hero_area',visual:'garen_q', x: target.x, y: target.y, radius: target.radius, color: '#fcd34d' });
        }
      },
    };
  },

  beforeDamage(_room, p, amount, attacker, _sourceTag, dmgType) {
    if (attacker && attacker.team !== p.team &&
        (attacker.kind === 'player' || (attacker.kind === 'structure' && attacker.structureType === 'turret'))) {
      p.heroState.passiveLock = P.recharge;
    }
    if (state(p, 'courage') > 0 && dmgType !== 'true') {
      return amount * (1 - W.damageReductionPct[state(p, 'wRank')]);
    }
    return amount;
  },

  modifyCCDuration(p, type, duration) {
    if (state(p, 'tenacity') <= 0 || type === 'knockup' || type === 'knockback') return duration;
    return duration * (1 - W.tenacityPct);
  },

  afterDamage(_room, p) {
    // Death stops the animation, buffs and scheduled hits immediately, even
    // though dead players are not advanced by the hero tick.
    if (!p.alive) {
      stopSpin(p);
      p.heroState.qSpeed = 0;
      p.heroState.qEmpower = 0;
      p.heroState.courage = 0;
      p.heroState.tenacity = 0;
    }
  },

  passive(p) {
    return { cd: state(p, 'passiveLock'), maxCd: P.recharge, active: p.alive && state(p, 'passiveLock') <= 0 };
  },

  skillState(p, skill) {
    const activeTimer = !p.alive ? 0 : skill === 'Q' ? state(p, 'qEmpower') :
      skill === 'W' ? state(p, 'courage') : skill === 'E' ? state(p, 'spinRemaining') : 0;
    return { active: activeTimer > 0, activeTimer, activeDuration:skill==='Q'?Q.empowerDuration:skill==='W'?W.duration:skill==='E'?E.duration:undefined };
  },
};
