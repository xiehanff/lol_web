import {
  COMBAT_TUNING,
  VAYNE_E,
  VAYNE_Q,
  VAYNE_R
} from './champions.js';
import {
  resetBasicAttack
} from './combat.js';
import { sweepTerrain } from './physics.js';
import type { SkillKey } from './protocol.js';
import { prepareTargetCast } from './skillRules.js';
import type { CombatUnit,GameRoomContext,PlayerEntity } from './types.js';

export function castVayne(room: GameRoomContext, p: PlayerEntity, skill: SkillKey, tx: number, ty: number, rIdx: number, targetId?: string): boolean {
    if (skill === 'Q') {
      if (p.cooldowns.Q > 0 || p.vayneQWaitingCd) return false;
      if (p.mp < VAYNE_Q.mana) return false;
      p.mp -= VAYNE_Q.mana;
      // Resume only an explicit attack in range after the roll, not old
      // movement/attack-move or an unfinished windup.
      const resumeAttackTargetId = !p.attackMoveTarget && !p.moveTarget ? p.attackTargetId ?? undefined : undefined;
      resetBasicAttack(p);
      prepareTargetCast(p);
      p.pendingCast = null;

      let dx = tx - p.x;
      let dy = ty - p.y;
      const len = Math.hypot(dx, dy);
      if (len < 0.01) {
        dx = Math.cos(p.facing);
        dy = Math.sin(p.facing);
      } else {
        dx /= len;
        dy /= len;
      }
      p.facing = Math.atan2(dy, dx);
      p.moveTarget = null;
      p.dash = {
        kind: 'vayne_q',
        resumeAttackTargetId,
        startX: p.x,
        startY: p.y,
        targetX: p.x + dx * VAYNE_Q.dashDist,
        targetY: p.y + dy * VAYNE_Q.dashDist,
        dirX: dx,
        dirY: dy,
        maxDist: VAYNE_Q.dashDist,
        traveled: 0,
        speed: VAYNE_Q.dashSpeed,
        elapsed: 0,
        maxDuration: VAYNE_Q.dashDist / VAYNE_Q.dashSpeed + VAYNE_Q.dashTimeGrace,
      };
      // Empower next AA; cooldown starts only when consumed or expired.
      p.vayneQEmpowered = true;
      p.vayneQEmpowerTimer = VAYNE_Q.empowerDuration;
      p.vayneQWaitingCd = true; // CD starts after empowered AA fires or its window expires

      const trail = sweepTerrain(room,p.x,p.y,dx,dy,VAYNE_Q.dashDist,p.radius);
      room.emitEffect({
        kind: 'vayne_tumble',
        x: p.x,
        y: p.y,
        x2: p.x + dx * trail,
        y2: p.y + dy * trail,
        color: p.themeColor.light,
      },{subjectId:p.id});
      p.anim = 'dash';
      return true;
    }

    if (skill === 'W') return false; // Passive skill

    if (skill === 'E') {
      if (p.cooldowns.E > 0) return false;
      if (p.mp < VAYNE_E.mana) return false;

      let target: CombatUnit | null = targetId ? room.getUnit(targetId) : null;
      if (!target || target.team === p.team || !target.alive || target.kind === 'structure') {
        return false;
      }
      if (!target) return false;
      if (target.kind === 'player' && !room.isEnemyVisibleToTeam(target, p.team)) return false;

      const dist = Math.hypot(target.x - p.x, target.y - p.y);
      if (dist > VAYNE_E.range + target.radius) {
        prepareTargetCast(p);
        p.pendingCast = { skill: 'E', targetId: target.id };
        p.moveTarget = { x: target.x, y: target.y };
        return false;
      }

      prepareTargetCast(p);
      p.moveTarget = null;
      p.pendingCast = null;
      p.mp -= VAYNE_E.mana;
      p.cooldowns.E = VAYNE_E.cd[rIdx];
      p.invisibleRemaining = 0; // Casting E breaks stealth
      p.bushRevealTimer = COMBAT_TUNING.bushRevealSeconds;
      p.facing = Math.atan2(target.y - p.y, target.x - p.x);
      p.castSkill = skill;
      p.anim = 'cast';
      p.animTimer = VAYNE_E.castSeconds;

      const baseDmg = VAYNE_E.baseDmg[rIdx] + p.stats.bonusAd * VAYNE_E.bonusAdRatio;
      room.projectiles.push({
        id: `proj_${room.nextEntityId++}`,
        kind: 'vayne_e',
        visual:p.vayneRRemaining>0?'vayne_r_e':'vayne_e',
        team: p.team,
        ownerId: p.id,
        ownerColor: p.themeColor.light,
        targetId: target.id,
        x: p.x,
        y: p.y,
        vx: 0,
        vy: 0,
        speed: VAYNE_E.missileSpeed,
        radius: VAYNE_E.missileRadius,
        damage: baseDmg,
        dmgType: 'physical',
        sourceTag: 'skill',
        applyVayneW: true,
        vayneEBonusDmg: baseDmg * VAYNE_E.wallBonusMult,
        vayneEKnockback: VAYNE_E.knockbackDist,
      });
      return true;
    }

    if (skill === 'R') {
      if (p.cooldowns.R > 0) return false;
      if (p.mp < VAYNE_R.mana) return false;
      p.mp -= VAYNE_R.mana;
      p.cooldowns.R = VAYNE_R.cd[rIdx];
      const dur = VAYNE_R.duration[rIdx];
      p.castSkill = skill;
      p.anim = 'cast';
      p.animTimer = VAYNE_R.castSeconds;
      p.vayneRRemaining = dur;
      p.vayneRMaxDuration = dur;
      // Reduce any running Q cooldown proportionally
      if (p.cooldowns.Q > 0) {
        p.cooldowns.Q *= 1 - VAYNE_R.qCdReduction[rIdx];
      }
      room.emitEffect({
        kind: 'vayne_r',
        x: p.x,
        y: p.y,
        radius: 64,
        color: p.themeColor.hex,
      },{subjectId:p.id});
      room.emitEffect({
        kind: 'text',
        x: p.x,
        y: p.y - 54,
        text: '终极时刻!',
        color: p.themeColor.light,
      },{subjectId:p.id});
      return true;
    }

  return false;
}
