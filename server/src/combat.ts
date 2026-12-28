import {
  CHAMPIONS,
  MALPHITE_P,
  MALPHITE_W,
  VAYNE_R,
  VAYNE_W,
  VI_P,
  VI_W,
} from './champions.js';
import type {
  CombatUnit,
  GameRoomContext,
  PlayerEntity,
  StructureEntity,
} from './types.js';

export function getTotalShield(p: PlayerEntity): number {
  let total = 0;
  for (const s of p.shields) {
    if (s.amount > 0) total += s.amount;
  }
  return total;
}

export function hasMalphiteShield(p: PlayerEntity): boolean {
  return p.championId === 'malphite' && p.shields.some((s) => s.source === 'malphite_p' && s.amount > 0);
}

export function hasViShield(p: PlayerEntity): boolean {
  return p.championId === 'vi' && p.shields.some((s) => s.source === 'vi_p' && s.amount > 0);
}

export function computeStats(p: PlayerEntity, room?: GameRoomContext): void {
  const def = CHAMPIONS[p.championId];
  const lvScale = p.level - 1;

  const maxHp = Math.round(def.hp + def.hpPerLv * lvScale);
  const maxMp = Math.round(def.mp + def.mpPerLv * lvScale);
  const baseAd = def.ad + def.adPerLv * lvScale;

  let bonusAd = 0;
  if (p.championId === 'vayne' && p.vayneRRemaining > 0 && p.ranks.R > 0) {
    bonusAd += VAYNE_R.bonusAd[p.ranks.R - 1];
  }
  const ad = baseAd + bonusAd;

  // Armor calculation
  let armor = def.armor + def.armorPerLv * lvScale;
  if (p.championId === 'malphite' && p.ranks.W > 0) {
    let pct = MALPHITE_W.passiveArmorPct[p.ranks.W - 1];
    if (hasMalphiteShield(p)) {
      pct *= 3; // Tripled while Granite Shield is active (1:1 LOL rule!)
    }
    armor *= 1 + pct;
  }
  if (p.armorShredRemaining > 0) {
    armor *= 1 - VI_W.armorShredPct;
  }

  const mr = def.mr + def.mrPerLv * lvScale;

  // Attack Speed calculation
  let bonusAsPct = def.asPerLvPct * lvScale;
  if (p.championId === 'vi' && p.viWAsBuffTimer > 0) {
    bonusAsPct += p.viWAsBuffPct;
  }
  let as = def.as * (1 + bonusAsPct);
  if (p.asSlowRemaining > 0) {
    as *= Math.max(0.2, 1 - p.asSlowPct);
  }
  as = Math.min(2.5, Math.max(0.25, as));

  // Movement Speed calculation
  let flatMsBonus = 0;
  if (p.championId === 'vayne' && room && p.moveTarget) {
    const mdx = p.moveTarget.x - p.x;
    const mdy = p.moveTarget.y - p.y;
    const mLen = Math.hypot(mdx, mdy);
    if (mLen > 5) {
      const mnx = mdx / mLen;
      const mny = mdy / mLen;
      const enemyTeam = p.team === 'blue' ? 'red' : 'blue';
      for (const other of room.players.values()) {
        if (!other.joined || !other.alive || other.team !== enemyTeam) continue;
        if (!room.isEnemyVisibleToTeam(other, p.team)) continue;
        const edx = other.x - p.x;
        const edy = other.y - p.y;
        const dist = Math.hypot(edx, edy);
        if (dist > 0 && dist <= 2000) {
          const dot = (edx / dist) * mnx + (edy / dist) * mny;
          if (dot > 0.35) {
            flatMsBonus = p.vayneRRemaining > 0 ? 90 : 30;
            break;
          }
        }
      }
    }
  }

  let ms = def.ms + flatMsBonus;
  if (p.hasteRemaining > 0) {
    ms *= 1 + p.hastePct;
  }
  if (p.slowRemaining > 0) {
    ms *= Math.max(0.2, 1 - p.slowPct);
  }
  if (p.viQCharging) {
    ms *= 1 - 0.15; // Vi Q -15% self MS while charging
  }
  // Smaller arena: preserve the relative speed of champions and buffs.
  ms = Math.max(82.5, ms * 0.75);

  let range = def.range;
  if (p.championId === 'malphite' && p.malphiteWActiveTimer > 0) {
    range += MALPHITE_W.bonusRange;
  }
  if (p.championId === 'vi' && p.viEEmpowered) {
    range += 50;
  }

  p.stats = { maxHp, maxMp, baseAd, bonusAd, ad, armor, mr, as, ms, range };
}

export function getStructureInvulnerable(room: GameRoomContext, s: StructureEntity): boolean {
  if (s.structureType !== 'nexus') return false;
  const turretId = s.team === 'blue' ? 'blue_turret' : 'red_turret';
  const turret = room.structures.get(turretId);
  return Boolean(turret && turret.alive);
}

export function applyDamage(
  room: GameRoomContext,
  attacker: CombatUnit | null,
  target: CombatUnit,
  rawAmount: number,
  dmgType: 'physical' | 'magic' | 'true',
  sourceTag: string
): number {
  if (!target.alive || rawAmount <= 0 || room.matchState === 'ended') return 0;

  if (target.kind === 'structure' && getStructureInvulnerable(room, target)) {
    return 0;
  }

  let finalDmg = rawAmount;
  if (dmgType === 'physical') {
    const armor =
      target.kind === 'player'
        ? target.stats.armor
        : target.kind === 'minion'
          ? target.armor * (target.armorShredRemaining > 0 ? 1 - VI_W.armorShredPct : 1)
          : target.armor;
    finalDmg = armor >= 0 ? rawAmount * (100 / (100 + armor)) : rawAmount * (2 - 100 / (100 - armor));
  } else if (dmgType === 'magic') {
    const mr = target.kind === 'player' ? target.stats.mr : target.mr;
    finalDmg = mr >= 0 ? rawAmount * (100 / (100 + mr)) : rawAmount * (2 - 100 / (100 - mr));
  }

  // Round nicely for display while keeping precision for lethal checks
  const displayDmg = Math.max(1, Math.round(finalDmg));

  // Record attacker stats & aggro
  if (attacker && attacker.kind === 'player') {
    if (target.kind === 'player' && target.team !== attacker.team) {
      attacker.damageDealt += displayDmg;
      target.recentDamagers.set(attacker.id, room.time);
      attacker.recentVictimsDamaged.set(target.id, room.time);
      // Turret aggro switch when damaging an enemy champion
      room.switchTurretAggro(attacker, target);
    } else if (target.kind === 'minion' && target.team !== attacker.team) {
      target.recentDamagers.set(attacker.id, room.time);
    }
  }

  // Malphite Granite Shield timer ALWAYS resets on taking any damage (even if absorbed!)
  if (target.kind === 'player') {
    target.lastDamagedTime = room.time;
    if (target.championId === 'malphite') {
      target.malphitePassiveTimer = MALPHITE_P.getRechargeTime(target.level);
    }
  }

  // Shields absorb damage first (shortest duration first; persistent Infinity last)
  let remaining = finalDmg;
  if (target.kind === 'player' && target.shields.length > 0) {
    target.shields.sort((a, b) => a.remaining - b.remaining);
    for (let i = 0; i < target.shields.length && remaining > 0; i++) {
      const s = target.shields[i];
      if (s.amount <= 0) continue;
      const absorbed = Math.min(s.amount, remaining);
      s.amount -= absorbed;
      remaining -= absorbed;
      if (s.amount <= 0 && s.source === 'malphite_p') {
        room.emitEffect({ kind: 'malphite_shield_break', x: target.x, y: target.y, radius: 42 });
      }
    }
    target.shields = target.shields.filter((s) => s.amount > 0);
  }

  if (remaining > 0) {
    target.hp = Math.max(0, target.hp - remaining);
  }

  // Emit floating damage number
  room.emitEffect({
    kind: 'dmg',
    x: target.x + (Math.random() - 0.5) * 18,
    y: target.y - (target.kind === 'structure' ? 48 : 28) + (Math.random() - 0.5) * 8,
    text: String(displayDmg),
    dmgType,
  });

  if (sourceTag === 'aa' || sourceTag === 'skill') {
    room.emitEffect({
      kind: 'hit',
      x: target.x,
      y: target.y,
      color: attacker && attacker.kind === 'player' ? attacker.themeColor.hex : '#e2e8f0',
    });
  }

  // Handle death
  if (target.hp <= 0) {
    handleUnitDeath(room, attacker, target);
  }

  return finalDmg;
}

function handleUnitDeath(
  room: GameRoomContext,
  killer: CombatUnit | null,
  victim: CombatUnit
): void {
  victim.alive = false;
  victim.hp = 0;

  if (victim.kind === 'player') {
    victim.deaths += 1;
    victim.anim = 'dead';
    victim.respawnTimer = 6 + victim.level * 0.6;
    victim.moveTarget = null;
    victim.attackTargetId = null;
    victim.attackMoveTarget = null;
    victim.pendingCast = null;
    victim.dash = null;
    victim.knockback = null;
    victim.viQCharging = false;
    victim.invisibleRemaining = 0;
    victim.vayneRRemaining = 0;
    victim.shields = [];
    victim.ccHardType = null;
    victim.ccHardRemaining = 0;
    victim.vayneWStacksBy.clear();
    victim.viWStacksBy.clear();

    if (victim.team === 'blue') room.redKills += 1;
    else room.blueKills += 1;

    // Resolve champion killer (last hitter or most recent damager within 10s)
    let champKiller: PlayerEntity | null = killer && killer.kind === 'player' ? killer : null;
    if (!champKiller) {
      let bestTime = -1;
      for (const [id, t] of victim.recentDamagers.entries()) {
        if (room.time - t <= 10 && t > bestTime) {
          const p = room.players.get(id);
          if (p && p.joined && p.team !== victim.team) {
            bestTime = t;
            champKiller = p;
          }
        }
      }
    }

    if (champKiller) {
      champKiller.kills += 1;
    }

    // Assists & Vayne R takedown extension (within 3s!)
    const enemyTeam = victim.team === 'blue' ? 'red' : 'blue';
    for (const p of room.players.values()) {
      if (!p.joined || p.team !== enemyTeam) continue;
      const lastHit = p.recentVictimsDamaged.get(victim.id);
      if (lastHit !== undefined) {
        if (p.id !== champKiller?.id && room.time - lastHit <= 10) {
          p.assists += 1;
        }
        // Vayne R extension: +4s on takedown of champion damaged within 3s (capped at initial max duration)
        if (
          p.championId === 'vayne' &&
          p.vayneRRemaining > 0 &&
          room.time - lastHit <= VAYNE_R.takedownWindow
        ) {
          p.vayneRRemaining = Math.min(
            p.vayneRMaxDuration,
            p.vayneRRemaining + VAYNE_R.takedownExtend
          );
          room.emitEffect({
            kind: 'text',
            x: p.x,
            y: p.y - 54,
            text: '终极时刻 +4s!',
            color: '#c084fc',
          });
        }
      }
    }

    // Grant kill XP to enemy team nearby
    room.grantXp(enemyTeam, victim.x, victim.y, 180 + victim.level * 45, champKiller?.id);

    room.emitEffect({
      kind: 'death',
      x: victim.x,
      y: victim.y,
      color: victim.themeColor.hex,
    });
    room.broadcastKillFeed(champKiller ?? killer, victim);
    victim.recentDamagers.clear();
  } else if (victim.kind === 'minion') {
    const enemyTeam = victim.team === 'blue' ? 'red' : 'blue';
    if (killer && killer.kind === 'player' && killer.team === enemyTeam) {
      killer.cs += 1;
    }
    room.grantXp(enemyTeam, victim.x, victim.y, victim.minionType === 'melee' ? 62 : 34, killer?.id);
    room.minions.delete(victim.id);
  } else if (victim.kind === 'structure') {
    victim.targetId = null;
    room.emitEffect({
      kind: 'turret_destroy',
      x: victim.x,
      y: victim.y,
      radius: 90,
      color: victim.team === 'blue' ? '#60a5fa' : '#f87171',
    });
    const enemyTeam = victim.team === 'blue' ? 'red' : 'blue';
    room.grantXp(enemyTeam, victim.x, victim.y, 260);
    if (victim.structureType === 'nexus') {
      room.matchState = 'ended';
      room.winner = enemyTeam;
      room.rematchVotes.clear();
    }
  }
}

export function applyHeal(room: GameRoomContext, target: PlayerEntity, amount: number): void {
  if (!target.alive || amount <= 0) return;
  const before = target.hp;
  target.hp = Math.min(target.stats.maxHp, target.hp + amount);
  const actual = Math.round(target.hp - before);
  if (actual >= 1) {
    room.emitEffect({
      kind: 'heal',
      x: target.x + (Math.random() - 0.5) * 14,
      y: target.y - 34,
      text: `+${actual}`,
      dmgType: 'heal',
    });
  }
}

export function applyCC(
  room: GameRoomContext,
  target: CombatUnit,
  type: 'stun' | 'knockup' | 'knockback' | 'slow' | 'as_slow',
  duration: number,
  magnitude = 0,
  _sourceId?: string
): boolean {
  if (!target.alive || target.kind === 'structure') return false;

  if (target.kind === 'player' && target.unstoppable) {
    room.emitEffect({
      kind: 'text',
      x: target.x,
      y: target.y - 46,
      text: '不可阻挡!',
      color: '#fbbf24',
    });
    return false;
  }

  if (type === 'slow') {
    if (magnitude >= target.slowPct || target.slowRemaining <= 0.1) {
      target.slowPct = magnitude;
      target.slowRemaining = Math.max(target.slowRemaining, duration);
    }
    return true;
  }

  if (type === 'as_slow') {
    if (magnitude >= target.asSlowPct || target.asSlowRemaining <= 0.1) {
      target.asSlowPct = magnitude;
      target.asSlowRemaining = Math.max(target.asSlowRemaining, duration);
    }
    return true;
  }

  // Hard CC
  if (duration >= target.ccHardRemaining || target.ccHardType === null) {
    target.ccHardType = type;
    target.ccHardRemaining = duration;
    if (target.kind === 'player') {
      target.ccHardTotal = duration;
    }
  }

  // Hard CC interrupts Vi Q charge (1:1 rule: refunds 50% mana & sets Q CD to 3s)
  if (target.kind === 'player') {
    target.aaWindup = 0;
    target.aaWindupTargetId = null;
    target.pendingCast = null;
    if (target.viQCharging && target.ranks.Q > 0) {
      target.viQCharging = false;
      target.viQChargeElapsed = 0;
      const qMana = [50, 60, 70, 80, 90][target.ranks.Q - 1];
      target.mp = Math.min(target.stats.maxMp, target.mp + qMana * 0.5);
      target.cooldowns.Q = 3.0;
      room.emitEffect({
        kind: 'text',
        x: target.x,
        y: target.y - 48,
        text: '蓄力打断!',
        color: '#f87171',
      });
    }
    if (target.dash && target.dash.kind === 'vayne_q') {
      target.dash = null;
    }
  }

  const label = type === 'knockup' ? '击飞!' : type === 'knockback' ? '击退!' : '眩晕!';
  room.emitEffect({
    kind: 'text',
    x: target.x,
    y: target.y - 44,
    text: label,
    color: '#fde047',
  });
  return true;
}

export function clearVayneWFromOtherTargets(room: GameRoomContext, vayne: PlayerEntity, newTargetId: string): void {
  if (vayne.vayneWCurrentTargetId && vayne.vayneWCurrentTargetId !== newTargetId) {
    const prev = room.getUnit(vayne.vayneWCurrentTargetId);
    if (prev && (prev.kind === 'player' || prev.kind === 'minion')) {
      prev.vayneWStacksBy.delete(vayne.id);
    }
    vayne.vayneWStacksOnTarget = 0;
  }
  vayne.vayneWCurrentTargetId = newTargetId;
}

export function applyVayneWStack(
  room: GameRoomContext,
  vayne: PlayerEntity,
  target: CombatUnit
): void {
  if (vayne.championId !== 'vayne' || vayne.ranks.W <= 0) return;
  if (target.kind === 'structure' || !target.alive) return;

  // Exact 1:1 rule: switching targets clears stacks from previous target
  clearVayneWFromOtherTargets(room, vayne, target.id);

  const cur = (target.vayneWStacksBy.get(vayne.id) ?? 0) + 1;
  if (cur >= 3) {
    target.vayneWStacksBy.delete(vayne.id);
    vayne.vayneWStacksOnTarget = 0;

    const rIdx = vayne.ranks.W - 1;
    const maxHp = target.kind === 'player' ? target.stats.maxHp : target.maxHp;
    let dmg = Math.max(VAYNE_W.minDmg[rIdx], maxHp * VAYNE_W.maxHpRatio[rIdx]);
    if (target.kind === 'minion') {
      dmg = Math.min(VAYNE_W.minionCap, dmg);
    }
    room.emitEffect({
      kind: 'vayne_w_proc',
      x: target.x,
      y: target.y,
      radius: 44,
      color: vayne.themeColor.light,
    });
    applyDamage(room, vayne, target, dmg, 'true', 'vayne_w');
  } else {
    target.vayneWStacksBy.set(vayne.id, cur);
    vayne.vayneWStacksOnTarget = cur;
  }
}

export function applyViWStack(
  room: GameRoomContext,
  vi: PlayerEntity,
  target: CombatUnit
): void {
  if (vi.championId !== 'vi' || vi.ranks.W <= 0) return;
  if (target.kind === 'structure' || !target.alive) return;

  // Independent per target, 4s duration
  const entry = target.viWStacksBy.get(vi.id);
  const cur = (entry ? entry.count : 0) + 1;

  if (cur >= 3) {
    target.viWStacksBy.delete(vi.id);
    const rIdx = vi.ranks.W - 1;
    const maxHp = target.kind === 'player' ? target.stats.maxHp : target.maxHp;
    const bonusPct = vi.stats.bonusAd / VI_W.bonusAdPer1Pct / 100;
    const dmg = maxHp * (VI_W.maxHpRatio[rIdx] + bonusPct);

    // Shred 20% armor for 4s
    target.armorShredRemaining = VI_W.shredDuration;
    // Grant Vi AS buff for 4s
    vi.viWAsBuffPct = VI_W.asBonusPct[rIdx];
    vi.viWAsBuffTimer = VI_W.asDuration;
    // Reduce Vi Passive Blast Shield remaining CD by 4s!
    if (vi.viPassiveCd > 0) {
      vi.viPassiveCd = Math.max(0, vi.viPassiveCd - VI_W.passiveCdRefund);
    }

    room.emitEffect({
      kind: 'vi_w_proc',
      x: target.x,
      y: target.y,
      radius: 48,
      color: vi.themeColor.hex,
    });
    applyDamage(room, vi, target, dmg, 'physical', 'vi_w');
  } else {
    target.viWStacksBy.set(vi.id, { count: cur, timer: VI_W.stackDuration });
  }
}

export function triggerViPassiveShield(room: GameRoomContext, vi: PlayerEntity): void {
  if (vi.championId !== 'vi' || !vi.alive) return;
  if (vi.viPassiveCd > 0) return;

  const amount = Math.round(vi.stats.maxHp * VI_P.shieldMaxHpRatio);
  // Replace existing Vi shield if any
  vi.shields = vi.shields.filter((s) => s.source !== 'vi_p');
  vi.shields.push({
    source: 'vi_p',
    amount,
    remaining: VI_P.duration,
  });
  vi.viPassiveCd = VI_P.getCd(vi.level);

  room.emitEffect({
    kind: 'vi_shield',
    x: vi.x,
    y: vi.y,
    radius: 40,
    color: vi.themeColor.light,
  });
}
