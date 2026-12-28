import {
  MALPHITE_W,
  VI_E
} from './champions.js';
import {
  applyDamage,
  applyViWStack,
  triggerViPassiveShield
} from './combat.js';
import type { CombatUnit,GameRoomContext,PlayerEntity } from './types.js';

export function triggerMalphiteWCone(
  room: GameRoomContext,
  malphite: PlayerEntity,
  primaryTarget: CombatUnit,
  isFirstHit: boolean
): void {
  const rIdx = Math.max(0, malphite.ranks.W - 1);
  if (isFirstHit && primaryTarget.kind !== 'structure') {
    const bonus = MALPHITE_W.firstHitBase[rIdx] + malphite.stats.armor * MALPHITE_W.firstHitArmorRatio;
    applyDamage(room, malphite, primaryTarget, bonus, 'physical', 'skill');
  }

  const angle = Math.atan2(primaryTarget.y - malphite.y, primaryTarget.x - malphite.x);
  const coneDmg = MALPHITE_W.coneBase[rIdx] + malphite.stats.armor * MALPHITE_W.coneArmorRatio;
  const enemyTeam = malphite.team === 'blue' ? 'red' : 'blue';

  room.emitEffect({
    kind: 'malphite_w_cone',
    x: malphite.x,
    y: malphite.y,
    angle,
    radius: MALPHITE_W.coneLength,
    halfAngle: MALPHITE_W.coneHalfAngle,
    color: malphite.themeColor.hex,
  });

  for (const u of room.getTeamUnits(enemyTeam)) {
    if (!u.alive || u.kind === 'structure') continue;
    const dx = u.x - malphite.x;
    const dy = u.y - malphite.y;
    const dist = Math.hypot(dx, dy);
    if (u.id===primaryTarget.id || dist <= MALPHITE_W.coneLength + u.radius) {
      let diff = Math.atan2(dy, dx) - angle;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      if (Math.abs(diff) <= MALPHITE_W.coneHalfAngle || u.id === primaryTarget.id) {
        applyDamage(room, malphite, u, coneDmg, 'physical', 'skill');
      }
    }
  }
}

export function triggerViEShockwave(
  room: GameRoomContext,
  vi: PlayerEntity,
  primaryTarget: CombatUnit
): void {
  const rIdx = Math.max(0, vi.ranks.E - 1);
  const bonusDmg = VI_E.bonusDmg[rIdx] + vi.stats.ad * VI_E.totalAdRatio;
  const totalConeDmg = vi.stats.ad + bonusDmg;
  const angle = Math.atan2(primaryTarget.y - vi.y, primaryTarget.x - vi.x);
  const enemyTeam = vi.team === 'blue' ? 'red' : 'blue';

  // Bonus dmg on primary target & trigger Passive Blast Shield
  applyDamage(room, vi, primaryTarget, bonusDmg, 'physical', 'skill');
  applyViWStack(room, vi, primaryTarget);
  triggerViPassiveShield(room, vi);

  room.emitEffect({
    kind: 'vi_e_cone',
    x: primaryTarget.x,
    y: primaryTarget.y,
    angle,
    radius: VI_E.coneLength,
    halfAngle: VI_E.coneHalfAngle,
    color: vi.themeColor.light,
  });

  // Piercing cone behind primary target
  for (const u of room.getTeamUnits(enemyTeam)) {
    if (!u.alive || u.id === primaryTarget.id) continue;
    if (u.kind === 'structure') continue;
    const dx = u.x - primaryTarget.x;
    const dy = u.y - primaryTarget.y;
    const dist = Math.hypot(dx, dy);
    if (dist <= VI_E.coneLength + u.radius) {
      let diff = Math.atan2(dy, dx) - angle;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      if (Math.abs(diff) <= VI_E.coneHalfAngle) {
        applyDamage(room, vi, u, totalConeDmg, 'physical', 'skill');
      }
    }
  }
}
