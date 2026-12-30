import {
  COMBAT_TUNING,
  MALPHITE_E,
  MALPHITE_Q,
  MALPHITE_R,
  MALPHITE_W
} from './champions.js';
import {
  applyCC,
  applyDamage,
  resetBasicAttack
} from './combat.js';
import { clampToBridge,sweepTerrain } from './physics.js';
import type { SkillKey } from './protocol.js';
import { prepareTargetCast } from './skillRules.js';
import {PROJECTILE_HEIGHT} from './projectilePlane.js';
import {projectileLaunch} from './projectileTimeline.js';
import type { CombatUnit,GameRoomContext,PlayerEntity } from './types.js';

export function castMalphite(room: GameRoomContext, p: PlayerEntity, skill: SkillKey, tx: number, ty: number, rIdx: number, targetId?: string): boolean {
    if (skill === 'Q') {
      if (p.cooldowns.Q > 0) return false;
      const cost = MALPHITE_Q.mana[rIdx];
      if (p.mp < cost) return false;

      let target: CombatUnit | null = targetId ? room.getUnit(targetId) : null;
      if (!target || target.team === p.team || !target.alive || target.kind === 'structure') {
        return false;
      }
      if (!target) return false;
      if (target.kind === 'player' && !room.isEnemyVisibleToTeam(target, p.team)) return false;

      const dist = Math.hypot(target.x - p.x, target.y - p.y);
      if (dist > MALPHITE_Q.range + target.radius) {
        prepareTargetCast(p);
        p.pendingCast = { skill: 'Q', targetId: target.id };
        p.moveTarget = { x: target.x, y: target.y };
        return false;
      }

      prepareTargetCast(p);
      p.moveTarget = null;
      p.pendingCast = null;
      p.mp -= cost;
      p.cooldowns.Q = MALPHITE_Q.cd;
      p.bushRevealTimer = COMBAT_TUNING.bushRevealSeconds;
      p.facing = Math.atan2(target.y - p.y, target.x - p.x);
      p.castSkill = skill;
      p.anim = 'cast';
      p.animTimer = MALPHITE_Q.castSeconds;

      // Collision begins at the body center, independent of the casting
      // palm. Cosmetic clearance is handled by the client.
      const height=PROJECTILE_HEIGHT;
      const startX=p.x,startY=p.y;
      const launchAngle=Math.atan2(target.y-startY,target.x-startX);
      room.projectiles.push({
        visual:'malphite_q',visualHeight:height,
        visualLaunch:projectileLaunch(room,startX,startY,true,p.facing,Math.hypot(target.x-startX,target.y-startY),p.championId,target.kind,p),
        id: `proj_${room.nextEntityId++}`,
        kind: 'malphite_q',
        ownerLife:p.heroState,
        team: p.team,
        ownerId: p.id,
        ownerColor: p.themeColor.hex,
        targetId: target.id,
        x:startX,y:startY,vx:Math.cos(launchAngle)*MALPHITE_Q.missileSpeed,vy:Math.sin(launchAngle)*MALPHITE_Q.missileSpeed,
        speed: MALPHITE_Q.missileSpeed,
        radius: MALPHITE_Q.missileRadius,
        damage: MALPHITE_Q.dmg[rIdx],
        dmgType: 'magic',
        sourceTag: 'skill',
        malphiteQSlow: MALPHITE_Q.slowPct[rIdx],
        malphiteQDuration: MALPHITE_Q.duration,
      });
      return true;
    }

    if (skill === 'W') {
      if (p.cooldowns.W > 0) return false;
      const cost = MALPHITE_W.mana[rIdx];
      if (p.mp < cost) return false;
      p.mp -= cost;
      p.cooldowns.W = MALPHITE_W.cd[rIdx];
      p.malphiteWActiveTimer = MALPHITE_W.duration;
      p.malphiteWFirstHitReady = true;
      // W is an instant self buff; do not enter the movement-blocking cast state.
      resetBasicAttack(p);
      room.emitEffect({
        kind: 'text',
        x: p.x,
        y: p.y - 48,
        text: '雷霆拍击!',
        color: '#f59e0b',
      });
      return true;
    }

    if (skill === 'E') {
      if (p.cooldowns.E > 0) return false;
      const cost = MALPHITE_E.mana[rIdx];
      if (p.mp < cost) return false;
      p.mp -= cost;
      p.cooldowns.E = MALPHITE_E.cd;
      resetBasicAttack(p);
      p.bushRevealTimer = COMBAT_TUNING.bushRevealSeconds;
      p.castSkill = skill;
      p.anim = 'cast';
      p.animTimer = MALPHITE_E.castSeconds;

      const dmg = MALPHITE_E.dmg[rIdx] + p.stats.armor * MALPHITE_E.armorRatio;
      const asSlow = MALPHITE_E.asSlowPct[rIdx];
      const enemyTeam = p.team === 'blue' ? 'red' : 'blue';

      room.emitEffect({
        kind: 'malphite_e',
        x: p.x,
        y: p.y,
        radius: MALPHITE_E.radius,
        color: p.themeColor.hex,
      });

      for (const u of room.getTeamUnits(enemyTeam)) {
        if (!u.alive || u.kind === 'structure') continue;
        if (Math.hypot(u.x - p.x, u.y - p.y) <= MALPHITE_E.radius + u.radius) {
          applyDamage(room, p, u, dmg, 'magic', 'skill');
          applyCC(room, u, 'as_slow', MALPHITE_E.duration, asSlow, p.id);
        }
      }
      return true;
    }

    if (skill === 'R') {
      if (p.cooldowns.R > 0) return false;
      if (p.mp < MALPHITE_R.mana) return false;
      p.mp -= MALPHITE_R.mana;
      p.cooldowns.R = MALPHITE_R.cd[rIdx];
      p.pendingCast = null;
      p.moveTarget = null;
      p.attackTargetId = null;
      p.aaWindup = 0;

      let dx = tx - p.x;
      let dy = ty - p.y;
      let dist = Math.hypot(dx, dy);
      if (dist > MALPHITE_R.range) {
        dx = (dx / dist) * MALPHITE_R.range;
        dy = (dy / dist) * MALPHITE_R.range;
        dist = MALPHITE_R.range;
      }
      const clamped = clampToBridge(room, p.x + dx, p.y + dy, p.radius);
      // A solid structure can push the landing point outside cast range.
      // If that happens, stop just before the first obstacle on the original ray.
      if (Math.hypot(clamped.x - p.x, clamped.y - p.y) > MALPHITE_R.range && dist > 0) {
        const length = sweepTerrain(room, p.x, p.y, dx / dist, dy / dist, dist, p.radius);
        clamped.x = p.x + dx / dist * length;
        clamped.y = p.y + dy / dist * length;
      }
      const cdx = clamped.x - p.x;
      const cdy = clamped.y - p.y;
      const cDist = Math.hypot(cdx, cdy);

      p.facing = Math.atan2(cdy, cdx);
      p.unstoppable = true;
      p.dash = {
        kind: 'malphite_r',
        startX: p.x,
        startY: p.y,
        targetX: clamped.x,
        targetY: clamped.y,
        dirX: cDist > 0 ? cdx / cDist : 0,
        dirY: cDist > 0 ? cdy / cDist : 0,
        maxDist: cDist,
        traveled: 0,
        speed: MALPHITE_R.dashSpeed,
        elapsed: 0,
        maxDuration: cDist / MALPHITE_R.dashSpeed + MALPHITE_R.dashTimeGrace,
      };
      p.anim = 'dash';
      room.emitEffect({
        kind: 'text',
        x: p.x,
        y: p.y - 54,
        text: '势不可挡!',
        color: '#fbbf24',
      });
      return true;
    }

  return false;
}
