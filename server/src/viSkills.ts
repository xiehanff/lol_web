import {
  VI_E,
  VI_R
} from './champions.js';
import {
  resetBasicAttack,computeStats
} from './combat.js';
import type { SkillKey } from './protocol.js';
import { prepareTargetCast } from './skillRules.js';
import type { CombatUnit,GameRoomContext,PlayerEntity } from './types.js';
import { startViQCharge } from './viCharge.js';
import { DT } from './constants.js';

export function castVi(room: GameRoomContext, p: PlayerEntity, skill: SkillKey, tx: number, ty: number, rIdx: number, targetId?: string): boolean {
    if (skill === 'Q') {
      return startViQCharge(room, p, tx, ty);
    }

    if (skill === 'W') return false; // Passive skill

    if (skill === 'E') {
      if (p.viECharges <= 0 || p.viECastDelay > 0 || p.viEEmpowered) return false;
      const cost = VI_E.mana[rIdx];
      if (p.mp < cost) return false;
      p.mp -= cost;
      p.viECharges -= 1;
      if (p.viERechargeTimer <= 0) {
        p.viERechargeTimer = VI_E.rechargeCd[rIdx];
      }
      p.viECastDelay = VI_E.castDelay;
      p.viEEmpowered = true;
      p.viEEmpowerTimer = VI_E.empowerDuration;
      // E is an instant attack empowerment, not a separate blocking cast.
      // Buffer E within two server ticks of impact: the player can already
      // perceive the strike because snapshots arrive asynchronously. Earlier
      // windups are still canceled normally for a responsive AA reset.
      resetBasicAttack(p,p.aaWindup<=2*DT+1e-6);
      computeStats(p,room);
      room.emitEffect({
        kind: 'text',
        x: p.x,
        y: p.y - 46,
        text: '透体之劲!',
        color: p.themeColor.light,
      });
      return true;
    }

    if (skill === 'R') {
      if (p.cooldowns.R > 0) return false;
      const cost = VI_R.mana[rIdx];
      if (p.mp < cost) return false;

      let target: CombatUnit | null = targetId ? room.getUnit(targetId) : null;
      if (!target || target.kind !== 'player' || target.team === p.team || !target.alive) {
        return false;
      }
      if (!target || target.kind !== 'player') return false;
      if (!room.isEnemyVisibleToTeam(target, p.team)) return false;

      const dist = Math.hypot(target.x - p.x, target.y - p.y);
      if (dist > VI_R.range + target.radius) {
        prepareTargetCast(p);
        p.pendingCast = { skill: 'R', targetId: target.id };
        p.moveTarget = { x: target.x, y: target.y };
        return false;
      }

      prepareTargetCast(p);
      p.moveTarget = null;
      p.pendingCast = null;
      p.mp -= cost;
      p.cooldowns.R = VI_R.cd[rIdx];
      p.moveTarget = null;
      p.attackTargetId = null;
      p.aaWindup = 0;
      p.unstoppable = true;
      p.facing = Math.atan2(target.y - p.y, target.x - p.x);

      p.dash = {
        kind: 'vi_r',
        startX: p.x,
        startY: p.y,
        targetX: target.x,
        targetY: target.y,
        dirX: 0,
        dirY: 0,
        maxDist: VI_R.maxChaseDistance,
        traveled: 0,
        speed: VI_R.chaseSpeed,
        elapsed: 0,
        maxDuration: VI_R.chaseTimeout,
        targetId: target.id,
        hitIds: new Set<string>(),
      };
      p.anim = 'dash';
      room.emitEffect({
        kind: 'text',
        x: p.x,
        y: p.y - 54,
        text: '天霸横空烈轰!',
        color: p.themeColor.light,
      });
      return true;
    }

  return false;
}
