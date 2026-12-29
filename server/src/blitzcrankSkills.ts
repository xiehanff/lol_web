import hero from './config/blitzcrank.json' with { type: 'json' };
import type { HeroKit } from './heroKit.js';
import { addShield, beginCast, direction, enemiesInRadius, launchLine, pullTarget } from './heroRuntime.js';
import { applyCC, applyDamage, getAbsorbableShield, resetBasicAttack } from './combat.js';
import type { PlayerEntity } from './types.js';

const P = hero.skills.P.params;
const Q = hero.skills.Q.params;
const W = hero.skills.W.params;
const E = hero.skills.E.params;
const R = hero.skills.R.params;

const state = (p: PlayerEntity, key: string): number => p.heroState[key] ?? 0;
const fade = (value: number, dt: number): number => Math.max(0, value - dt);

export const blitzcrankKit: HeroKit = {
  reset(p) {
    p.heroState = {};
    p.heroMarks.clear();
  },

  cast(room, p, skill, tx, ty, i) {
    switch (skill) {
      case 'Q': {
        if (!beginCast(p, skill, Q.mana, Q.cd[i], Q.castSeconds)) return false;
        p.facing = direction(p, tx, ty).angle;
        launchLine(room, p, {
          tx, ty, range: Q.range, radius: Q.corridorRadius,
          speed: Q.speed, visual: 'blitz_hook', maxHits: 1,
          onHit(target) {
            if (!target.alive || target.kind === 'structure') return;
            applyDamage(room, p, target, Q.dmg[i], 'magic', 'skill');
            if (target.alive) {
              applyCC(room, target, 'stun', Q.stunDuration, 0, p.id);
              pullTarget(room, p, target, Q.stopGap, Q.pullSpeed);
            }
          },
        });
        return true;
      }
      case 'W':
        if (!beginCast(p, skill, W.mana, W.cd[i])) return false;
        p.heroState.overdrive = W.duration;
        p.heroState.overdriveSlow = 0;
        room.emitEffect({ kind: 'hero_area',visual:'blitzcrank_w', x: p.x, y: p.y, radius: p.radius, color: '#fbbf24' },{subjectId:p.id});
        return true;
      case 'E':
        // Empowerment is not allowed to be refreshed before it is consumed.
        if (state(p, 'powerFist') > 0 || !beginCast(p, skill, E.mana, E.cd[i])) return false;
        p.heroState.powerFist = E.duration;
        resetBasicAttack(p);
        room.emitEffect({ kind: 'hero_area',visual:'blitzcrank_e', x: p.x, y: p.y, radius: p.radius, color: '#93c5fd' },{subjectId:p.id});
        return true;
      case 'R':
        if (!beginCast(p, skill, R.mana, R.cd[i], R.castSeconds)) return false;
        room.emitEffect({ kind: 'hero_area',visual:'blitzcrank_r', x: p.x, y: p.y, radius: R.radius, color: '#a5f3fc' });
        for (const target of enemiesInRadius(room, p, p.x, p.y, R.radius)) {
          if (target.kind === 'structure' || !target.alive) continue;
          if (target.kind === 'player') target.shields = [];
          applyDamage(room, p, target, R.dmg[i], 'magic', 'skill');
          if (target.alive) applyCC(room, target, 'silence', R.silenceDuration, 0, p.id);
        }
        return true;
      default:
        return false;
    }
  },

  tick(room, p, dt) {
    p.heroState.barrierCd = fade(state(p, 'barrierCd'), dt);
    p.heroState.barrier = fade(state(p, 'barrier'), dt);
    p.heroState.powerFist = fade(state(p, 'powerFist'), dt);
    const overdrive = state(p, 'overdrive');
    if (overdrive > 0) {
      p.heroState.overdrive = fade(overdrive, dt);
      if (p.heroState.overdrive <= 0) {
        p.heroState.overdriveSlow = fade(W.slowDuration, Math.max(0, dt - overdrive));
      }
    } else {
      p.heroState.overdriveSlow = fade(state(p, 'overdriveSlow'), dt);
    }

    // Each target can hold at most one pending lightning strike; timers are
    // server-time absolute so a repeat hit cannot defer an already scheduled strike.
    for (const [id, due] of p.heroMarks) {
      const target = room.getUnit(id);
      if (!target?.alive || target.team === p.team || target.kind === 'structure') {
        p.heroMarks.delete(id);
        continue;
      }
      if (room.time < due) continue;
      p.heroMarks.delete(id);
      if (p.ranks.R <= 0) continue;
      applyDamage(room, p, target, R.passiveDmg[p.ranks.R - 1], 'magic', 'skill');
      room.emitEffect({ kind: 'hero_area',visual:'blitzcrank_r', x: target.x, y: target.y, radius: target.radius, color: '#a5f3fc' });
    }
  },

  modifyStats(p, stats) {
    if (state(p, 'overdrive') > 0 && p.ranks.W > 0) {
      const rank = p.ranks.W - 1;
      stats.ms *= 1 + W.msBonusPct[rank];
      stats.as *= 1 + W.asBonusPct[rank];
    } else if (state(p, 'overdriveSlow') > 0) {
      stats.ms *= 1 - W.selfSlowPct;
    }
    if (state(p, 'powerFist') > 0) stats.range += E.bonusRange;
  },

  onAttack(room, p) {
    const powered = state(p, 'powerFist') > 0 && p.ranks.E > 0;
    p.aaEmpoweredSnapshot=powered; // visual only: retain E pose after confirmed consumption
    if (powered) p.heroState.powerFist = 0;
    const canMark = p.ranks.R > 0 && p.cooldowns.R <= 0;
    if (!powered && !canMark) return;
    return {
      damage: powered ? p.stats.ad * E.totalAdRatio[p.ranks.E - 1] : p.stats.ad,
      onHit(target) {
        if (!target.alive || target.kind === 'structure') return;
        if (powered) {
          applyCC(room, target, 'knockup', E.knockupDuration, 0, p.id);
          room.emitEffect({ kind: 'hero_area',visual:'blitzcrank_e', x: target.x, y: target.y, radius: target.radius, color: '#93c5fd' });
        }
        if (canMark && !p.heroMarks.has(target.id)) {
          p.heroMarks.set(target.id, room.time + R.passiveDelay);
        }
      },
    };
  },

  beforeDamage(room, p, amount, _attacker, _sourceTag, dmgType) {
    if (state(p, 'barrierCd') > 0) return amount;
    const existing = getAbsorbableShield(p, dmgType);
    const threatensHealth = Math.max(0, amount - existing);
    if (threatensHealth <= 0 || p.hp - threatensHealth > p.stats.maxHp * P.thresholdPct) return amount;
    const shield = p.mp * P.manaShieldRatio;
    if (shield <= 0) return amount;
    p.heroState.barrierCd = P.cd;
    p.heroState.barrier = P.duration;
    // This hook runs before the shared shield absorption stage.
    addShield(p, shield, P.duration);
    room.emitEffect({ kind: 'hero_area',visual:'blitzcrank_p', x: p.x, y: p.y, radius: p.radius, color: '#38bdf8' },{subjectId:p.id});
    return amount;
  },

  passive(p) {
    return {
      cd: state(p, 'barrierCd'),
      maxCd: P.cd,
      active: state(p, 'barrier') > 0 && p.shields.some(s => s.amount > 0 && s.remaining > 0),
    };
  },

  skillState(p, skill) {
    if (skill === 'W') {
      const activeTimer = state(p, 'overdrive');
      return { active: activeTimer > 0, activeTimer, activeDuration:W.duration };
    }
    if (skill === 'E') {
      const activeTimer = state(p, 'powerFist');
      return { active: activeTimer > 0, activeTimer, activeDuration:E.duration };
    }
    if (skill === 'R') return { active: p.ranks.R > 0 && p.cooldowns.R <= 0 };
    return {};
  },
};
