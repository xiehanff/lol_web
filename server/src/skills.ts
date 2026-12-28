import {
  MALPHITE_E,
  MALPHITE_Q,
  MALPHITE_R,
  MALPHITE_W,
  VAYNE_E,
  VAYNE_Q,
  VAYNE_R,
  VI_E,
  VI_Q,
  VI_R,
  getSkillGeometry,
} from './champions.js';
import {
  applyCC,
  applyDamage,
  applyViWStack,
  triggerViPassiveShield,
} from './combat.js';
import {
  BRIDGE_BOTTOM,
  BRIDGE_LEFT,
  BRIDGE_RIGHT,
  BRIDGE_TOP,
} from './constants.js';
import type { SkillKey } from './protocol.js';
import type { CombatUnit, GameRoomContext, PlayerEntity } from './types.js';

export function checkTerrainCollision(
  room: GameRoomContext,
  x: number,
  y: number,
  radius: number
): boolean {
  if (
    x - radius <= BRIDGE_LEFT ||
    x + radius >= BRIDGE_RIGHT ||
    y - radius <= BRIDGE_TOP ||
    y + radius >= BRIDGE_BOTTOM
  ) {
    return true;
  }
  for (const s of room.structures.values()) {
    if (!s.alive) continue;
    if (Math.hypot(x - s.x, y - s.y) < s.radius + radius) {
      return true;
    }
  }
  return false;
}

export function clampToBridge(
  room: GameRoomContext,
  x: number,
  y: number,
  radius: number
): { x: number; y: number } {
  let nx = Math.max(BRIDGE_LEFT + radius, Math.min(BRIDGE_RIGHT - radius, x));
  let ny = Math.max(BRIDGE_TOP + radius, Math.min(BRIDGE_BOTTOM - radius, y));
  for (const s of room.structures.values()) {
    if (!s.alive) continue;
    const dx = nx - s.x;
    const dy = ny - s.y;
    const dist = Math.hypot(dx, dy);
    const minDist = s.radius + radius;
    if (dist < minDist) {
      if (dist < 0.001) {
        nx = s.x + minDist;
      } else {
        nx = s.x + (dx / dist) * minDist;
        ny = s.y + (dy / dist) * minDist;
      }
    }
  }
  ny = Math.max(BRIDGE_TOP + radius, Math.min(BRIDGE_BOTTOM - radius, ny));
  nx = Math.max(BRIDGE_LEFT + radius, Math.min(BRIDGE_RIGHT - radius, nx));
  return { x: nx, y: ny };
}

// Sweep a moving circle instead of testing only its end-of-tick position.
export function sweepTerrain(room: GameRoomContext, x: number, y: number, dx: number, dy: number, length: number, radius: number): number {
  let end = length;
  if (dx > 0) end = Math.min(end, (BRIDGE_RIGHT - radius - x) / dx);
  if (dx < 0) end = Math.min(end, (BRIDGE_LEFT + radius - x) / dx);
  if (dy > 0) end = Math.min(end, (BRIDGE_BOTTOM - radius - y) / dy);
  if (dy < 0) end = Math.min(end, (BRIDGE_TOP + radius - y) / dy);
  for (const s of room.structures.values()) {
    if (!s.alive) continue;
    const hit = rayCircle(x, y, dx, dy, s.x, s.y, radius + s.radius);
    if (hit !== null) end = Math.min(end, hit);
  }
  return Math.max(0, end);
}

export function rayCircle(x: number, y: number, dx: number, dy: number, cx: number, cy: number, radius: number): number | null {
  const ox = cx - x, oy = cy - y;
  const projection = ox * dx + oy * dy;
  const c = ox * ox + oy * oy - radius * radius;
  if (c <= 0) return projection > 0 ? 0 : null;
  if (projection < 0) return null;
  const discriminant = projection * projection - c;
  return discriminant < 0 ? null : projection - Math.sqrt(discriminant);
}

export function targetedCastRange(p: PlayerEntity, skill: SkillKey): number {
  const geometry = getSkillGeometry(p.championId, skill);
  return geometry?.kind === 'target' ? geometry.range : 0;
}

function prepareTargetCast(p: PlayerEntity): void {
  p.attackTargetId = null;
  p.attackMoveTarget = null;
  p.aaWindup = 0;
  p.aaWindupTargetId = null;
}

// Normal walking steers around solid towers/nexuses rather than grinding against their hull.
export function walkToward(room: GameRoomContext, x:number, y:number, tx:number, ty:number, radius:number, maxStep:number): {x:number;y:number} {
  let dx=tx-x,dy=ty-y;
  const distance=Math.hypot(dx,dy);
  if(distance<0.001)return{x,y};
  dx/=distance;dy/=distance;
  let nearest: {x:number;y:number;radius:number} | null=null, first=distance;
  for(const obstacle of room.structures.values()){
    if(!obstacle.alive)continue;
    const hit=rayCircle(x,y,dx,dy,obstacle.x,obstacle.y,obstacle.radius+radius+5);
    if(hit!==null&&hit<first){nearest=obstacle;first=hit;}
  }
  if(nearest){
    const ox=x-nearest.x,oy=y-nearest.y,d=Math.hypot(ox,oy);
    const clearance=nearest.radius+radius+8;
    if(d>0.001){
      // Choose side from the target's bearing; a head-on approach takes the upper side.
      const cross=ox*(ty-nearest.y)-oy*(tx-nearest.x);
      const side=Math.abs(cross)<0.001?1:Math.sign(cross);
      const angle=Math.atan2(oy,ox)+side*Math.acos(Math.min(1,clearance/Math.max(d,clearance)));
      const ahead=angle+side*.22;
      const wx=nearest.x+Math.cos(ahead)*clearance,wy=nearest.y+Math.sin(ahead)*clearance;
      const length=Math.hypot(wx-x,wy-y);
      if(length>.001){dx=(wx-x)/length;dy=(wy-y)/length;}
    }
  }
  const step=Math.min(distance,maxStep);
  return clampToBridge(room,x+dx*step,y+dy*step,radius);
}

export function getSkillManaCost(p: PlayerEntity, skill: SkillKey): number {
  const rank = p.ranks[skill];
  if (rank <= 0) return 0;
  const idx = rank - 1;
  if (p.championId === 'vayne') {
    if (skill === 'Q') return VAYNE_Q.mana;
    if (skill === 'E') return VAYNE_E.mana;
    if (skill === 'R') return VAYNE_R.mana;
    return 0;
  }
  if (p.championId === 'malphite') {
    if (skill === 'Q') return MALPHITE_Q.mana[idx];
    if (skill === 'W') return MALPHITE_W.mana[idx];
    if (skill === 'E') return MALPHITE_E.mana[idx];
    if (skill === 'R') return MALPHITE_R.mana;
    return 0;
  }
  // vi
  if (skill === 'Q') return VI_Q.mana[idx];
  if (skill === 'E') return VI_E.mana[idx];
  if (skill === 'R') return VI_R.mana[idx];
  return 0;
}

export function getSkillMaxCd(p: PlayerEntity, skill: SkillKey): number {
  const rank = p.ranks[skill];
  if (rank <= 0) return 0;
  const idx = rank - 1;
  if (p.championId === 'vayne') {
    if (skill === 'Q') {
      const base = VAYNE_Q.cd[idx];
      if (p.vayneRRemaining > 0 && p.ranks.R > 0) {
        return base * (1 - VAYNE_R.qCdReduction[p.ranks.R - 1]);
      }
      return base;
    }
    if (skill === 'E') return VAYNE_E.cd[idx];
    if (skill === 'R') return VAYNE_R.cd[idx];
    return 0;
  }
  if (p.championId === 'malphite') {
    if (skill === 'Q') return MALPHITE_Q.cd;
    if (skill === 'W') return MALPHITE_W.cd[idx];
    if (skill === 'E') return MALPHITE_E.cd;
    if (skill === 'R') return MALPHITE_R.cd[idx];
    return 0;
  }
  if (skill === 'Q') return VI_Q.cd[idx];
  if (skill === 'E') return VI_E.rechargeCd[idx];
  if (skill === 'R') return VI_R.cd[idx];
  return 0;
}

export function startViQCharge(
  room: GameRoomContext,
  p: PlayerEntity,
  aimX: number,
  aimY: number
): boolean {
  if (!p.alive || p.championId !== 'vi' || p.ranks.Q <= 0 || !Number.isFinite(aimX) || !Number.isFinite(aimY)) return false;
  if (p.ccHardRemaining > 0 || p.dash) return false;
  if (p.viQCharging) {
    // Second tap fires Q immediately
    releaseViQ(room, p, aimX, aimY);
    return true;
  }
  if (p.cooldowns.Q > 0) return false;
  const cost = getSkillManaCost(p, 'Q');
  if (p.mp < cost) return false;

  p.mp -= cost;
  p.viQCharging = true;
  p.facing = Math.atan2(aimY - p.y, aimX - p.x);
  p.viQChargeElapsed = 0;
  p.viQAimX = aimX;
  p.viQAimY = aimY;
  p.pendingCast = null;
  p.attackTargetId = null;
  p.attackMoveTarget = null;
  p.aaWindup = 0;
  return true;
}

export function releaseViQ(
  room: GameRoomContext,
  p: PlayerEntity,
  aimX: number,
  aimY: number
): boolean {
  if (!p.alive || p.championId !== 'vi' || !p.viQCharging) return false;
  const rIdx = p.ranks.Q - 1;
  const ratio = Math.min(1, p.viQChargeElapsed / VI_Q.maxPowerTime);
  p.viQCharging = false;
  p.viQChargeElapsed = 0;
  p.cooldowns.Q = VI_Q.cd[rIdx];

  const tx = Number.isFinite(aimX) ? aimX : p.viQAimX;
  const ty = Number.isFinite(aimY) ? aimY : p.viQAimY;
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
  const dist = VI_Q.minDist + (VI_Q.maxDist - VI_Q.minDist) * ratio;

  p.moveTarget = null;
  p.dash = {
    kind: 'vi_q',
    startX: p.x,
    startY: p.y,
    targetX: p.x + dx * dist,
    targetY: p.y + dy * dist,
    dirX: dx,
    dirY: dy,
    maxDist: dist,
    traveled: 0,
    speed: VI_Q.dashSpeed,
    elapsed: 0,
    maxDuration: dist / VI_Q.dashSpeed + 0.08,
    chargeRatio: ratio,
    hitIds: new Set<string>(),
  };
  p.anim = 'dash';
  return true;
}

export function executeCast(
  room: GameRoomContext,
  p: PlayerEntity,
  skill: SkillKey,
  targetX?: number,
  targetY?: number,
  targetId?: string,
  _fromPending = false
): boolean {
  if (!p.alive || room.matchState === 'ended') return false;
  if (!['Q', 'W', 'E', 'R'].includes(skill)) return false;
  if ((targetX !== undefined && !Number.isFinite(targetX)) || (targetY !== undefined && !Number.isFinite(targetY))) return false;
  if (p.ranks[skill] <= 0) return false;
  if (p.ccHardRemaining > 0) return false;

  // If Vi is charging Q and presses Q again, release
  if (p.championId === 'vi' && skill === 'Q' && p.viQCharging) {
    return releaseViQ(room, p, targetX ?? p.viQAimX, targetY ?? p.viQAimY);
  }

  // Block most casts while dashing
  if (p.dash) return false;

  // Block other casts during Vi Q charge (except letting Q release above)
  if (p.viQCharging) return false;

  const rIdx = p.ranks[skill] - 1;
  const tx = targetX ?? p.x + Math.cos(p.facing) * 200;
  const ty = targetY ?? p.y + Math.sin(p.facing) * 200;

  // ===================== VAYNE =====================
  if (p.championId === 'vayne') {
    if (skill === 'Q') {
      if (p.cooldowns.Q > 0 || p.vayneQWaitingCd) return false;
      if (p.mp < VAYNE_Q.mana) return false;
      p.mp -= VAYNE_Q.mana;
      prepareTargetCast(p);
      p.pendingCast = null;
      p.aaWindup = 0;

      let dx = tx - p.x;
      let dy = ty - p.y;
      const len = Math.hypot(dx, dy);
      if (len < 1) {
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
        maxDuration: VAYNE_Q.dashDist / VAYNE_Q.dashSpeed + 0.05,
      };
      // Empower next AA & reset AA timer immediately!
      p.aaCooldown = 0;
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
      });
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
      p.bushRevealTimer = 1.5;
      p.facing = Math.atan2(target.y - p.y, target.x - p.x);
      p.castSkill = skill;
      p.anim = 'cast';
      p.animTimer = 0.25;

      const baseDmg = VAYNE_E.baseDmg[rIdx] + p.stats.bonusAd * VAYNE_E.bonusAdRatio;
      room.projectiles.push({
        id: `proj_${room.nextEntityId++}`,
        kind: 'vayne_e',
        team: p.team,
        ownerId: p.id,
        ownerColor: p.themeColor.light,
        targetId: target.id,
        x: p.x,
        y: p.y,
        vx: 0,
        vy: 0,
        speed: VAYNE_E.missileSpeed,
        radius: 10,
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
      p.animTimer = 0.28;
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
      });
      room.emitEffect({
        kind: 'text',
        x: p.x,
        y: p.y - 54,
        text: '终极时刻!',
        color: p.themeColor.light,
      });
      return true;
    }
  }

  // ===================== MALPHITE =====================
  if (p.championId === 'malphite') {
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
      p.bushRevealTimer = 1.5;
      p.facing = Math.atan2(target.y - p.y, target.x - p.x);
      p.castSkill = skill;
      p.anim = 'cast';
      p.animTimer = 0.25;

      room.projectiles.push({
        id: `proj_${room.nextEntityId++}`,
        kind: 'malphite_q',
        team: p.team,
        ownerId: p.id,
        ownerColor: p.themeColor.hex,
        targetId: target.id,
        x: p.x,
        y: p.y,
        vx: 0,
        vy: 0,
        speed: MALPHITE_Q.missileSpeed,
        radius: 16,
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
      p.aaCooldown = 0; // AA reset!
      p.castSkill = skill;
      p.anim = 'cast';
      p.animTimer = 0.2;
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
      p.bushRevealTimer = 1.5;
      p.castSkill = skill;
      p.anim = 'cast';
      p.animTimer = 0.3;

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
        maxDuration: cDist / MALPHITE_R.dashSpeed + 0.12,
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
  }

  // ===================== VI =====================
  if (p.championId === 'vi') {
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
      p.aaCooldown = 0; // AA reset!
      p.castSkill = skill;
      p.anim = 'cast';
      p.animTimer = 0.2;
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
        maxDist: 2000,
        traveled: 0,
        speed: VI_R.chaseSpeed,
        elapsed: 0,
        maxDuration: 2.2,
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
  }

  return false;
}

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
    color: malphite.themeColor.hex,
  });

  for (const u of room.getTeamUnits(enemyTeam)) {
    if (!u.alive || u.kind === 'structure') continue;
    const dx = u.x - malphite.x;
    const dy = u.y - malphite.y;
    const dist = Math.hypot(dx, dy);
    if (dist <= MALPHITE_W.coneLength + u.radius) {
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
    color: vi.themeColor.light,
  });

  // Piercing 600u 45° cone behind primary target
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

export function updatePlayerDash(
  room: GameRoomContext,
  p: PlayerEntity,
  dt: number
): void {
  const d = p.dash;
  if (!d) return;
  d.elapsed += dt;

  if (d.kind === 'vayne_q') {
    const requested = Math.min(d.speed * dt, Math.max(0, d.maxDist - d.traveled));
    const step = sweepTerrain(room, p.x, p.y, d.dirX, d.dirY, requested, p.radius);
    p.x += d.dirX * step;
    p.y += d.dirY * step;
    d.traveled += step;
    if (step < requested - 0.0001 || d.traveled >= d.maxDist - 0.0001 || d.elapsed >= d.maxDuration) {
      p.dash = null;
      p.anim = 'idle';
      if (p.vayneRRemaining > 0) p.invisibleRemaining = VAYNE_Q.invisDuration;
    }
    return;
  }

  if (d.kind === 'malphite_r') {
    const step = Math.min(d.speed * dt, d.maxDist - d.traveled);
    p.x += d.dirX * step;
    p.y += d.dirY * step;
    d.traveled += step;
    if (d.traveled >= d.maxDist - 0.0001 || d.elapsed >= d.maxDuration) {
      const clamped = clampToBridge(room, p.x, p.y, p.radius);
      p.x = clamped.x;
      p.y = clamped.y;
      p.dash = null;
      p.unstoppable = false;
      p.anim = 'cast';
      p.castSkill = 'R';
      p.animTimer = 0.32;

      const rIdx = Math.max(0, p.ranks.R - 1);
      const dmg = MALPHITE_R.dmg[rIdx];
      const enemyTeam = p.team === 'blue' ? 'red' : 'blue';
      room.emitEffect({
        kind: 'malphite_r_impact',
        x: p.x,
        y: p.y,
        radius: MALPHITE_R.radius,
        color: p.themeColor.hex,
      });
      for (const u of room.getTeamUnits(enemyTeam)) {
        if (!u.alive || u.kind === 'structure') continue;
        if (Math.hypot(u.x - p.x, u.y - p.y) <= MALPHITE_R.radius + u.radius) {
          applyDamage(room, p, u, dmg, 'magic', 'skill');
          applyCC(room, u, 'knockup', MALPHITE_R.knockupDuration, 0, p.id);
        }
      }
    }
    return;
  }

  if (d.kind === 'vi_q') {
    const requested = Math.min(d.speed * dt, Math.max(0, d.maxDist - d.traveled));
    const ox = p.x, oy = p.y;
    let step = sweepTerrain(room, ox, oy, d.dirX, d.dirY, requested, p.radius);
    const terrainStopped = step < requested - 0.0001;

    const rIdx = Math.max(0, p.ranks.Q - 1);
    const ratio = d.chargeRatio ?? 0;
    const minDmg = VI_Q.minBaseDmg[rIdx] + p.stats.bonusAd * VI_Q.minBonusAdRatio;
    const maxDmg = VI_Q.maxBaseDmg[rIdx] + p.stats.bonusAd * VI_Q.maxBonusAdRatio;
    const dmg = minDmg + (maxDmg - minDmg) * ratio;

    const enemyTeam = p.team === 'blue' ? 'red' : 'blue';
    const hits = room.getTeamUnits(enemyTeam).filter(u => u.alive && u.kind !== 'structure' && !d.hitIds?.has(u.id))
      .map(u => ({ u, distance: Math.hypot(u.x-ox,u.y-oy) <= p.radius+u.radius+14 ? 0 : rayCircle(ox, oy, d.dirX, d.dirY, u.x, u.y, p.radius + u.radius + 14) }))
      .filter((h): h is { u: CombatUnit; distance: number } => h.distance !== null && h.distance <= step)
      .sort((a, b) => a.distance - b.distance);
    for (const { u, distance } of hits) {
      d.hitIds?.add(u.id);
      applyDamage(room, p, u, dmg, 'physical', 'skill');
      applyViWStack(room, p, u);
      triggerViPassiveShield(room, p);
      room.emitEffect({ kind: 'vi_q_hit', x: u.x, y: u.y, radius: 42, color: p.themeColor.light });
      if (u.kind === 'player') {
        step = distance;
        const hitX = ox + d.dirX * step, hitY = oy + d.dirY * step;
        applyCC(room, u, 'knockback', VI_Q.stunDuration, 0, p.id);
        startKnockback(room, u, hitX, hitY, VI_Q.knockbackDist, false, 0, p.id);
        p.dash = null;
        p.anim = 'cast';
        p.castSkill = 'Q';
        p.animTimer = 0.2;
        break;
      }
    }
    p.x = ox + d.dirX * step;
    p.y = oy + d.dirY * step;
    d.traveled += step;
    if (p.dash && (terrainStopped || d.traveled >= d.maxDist - 0.0001 || d.elapsed >= d.maxDuration)) {
      p.dash = null;
      p.anim = 'idle';
    }
    return;
  }

  if (d.kind === 'vi_r') {
    const target = d.targetId ? room.getUnit(d.targetId) : null;
    if (!target || !target.alive || target.kind !== 'player' || d.elapsed >= d.maxDuration) {
      p.dash = null;
      p.unstoppable = false;
      return;
    }

    const rIdx = Math.max(0, p.ranks.R - 1);
    const fullDmg = VI_R.dmg[rIdx] + p.stats.bonusAd * VI_R.bonusAdRatio;
    const dx = target.x - p.x;
    const dy = target.y - p.y;
    const dist = Math.hypot(dx, dy);
    const dirX = dist > 0.01 ? dx / dist : 1;
    const dirY = dist > 0.01 ? dy / dist : 0;
    p.facing = Math.atan2(dirY, dirX);

    const contact = p.radius + target.radius;
    const step = Math.min(d.speed * dt, Math.max(0, dist - contact));
    p.x += dirX * step;
    p.y += dirY * step;

    // Knock aside enemies in path (75% dmg + 0.5s displacement)
    const enemyTeam = p.team === 'blue' ? 'red' : 'blue';
    for (const u of room.getTeamUnits(enemyTeam)) {
      if (!u.alive || u.id === target.id || u.kind === 'structure') continue;
      if (d.hitIds?.has(u.id)) continue;
      if (Math.hypot(u.x - p.x, u.y - p.y) <= VI_R.pathHitRadius + u.radius) {
        d.hitIds?.add(u.id);
        applyDamage(room, p, u, fullDmg * VI_R.pathKnockAsideDmgRatio, 'physical', 'skill');
        if (u.kind === 'player' || u.kind === 'minion') {
          applyCC(room, u, 'knockback', VI_R.pathKnockAsideDuration, 0, p.id);
          startKnockback(room, u, p.x, p.y, 120, false, 0, p.id);
        }
      }
    }

    // Impact target!
    if (dist - step <= contact + 0.001) {
      p.dash = null;
      p.unstoppable = false;
      p.anim = 'cast';
      p.castSkill = 'R';
      p.animTimer = 0.32;
      applyCC(room, target, 'knockup', VI_R.knockupDuration, 0, p.id);
      applyDamage(room, p, target, fullDmg, 'physical', 'skill');
      triggerViPassiveShield(room, p);
      room.emitEffect({
        kind: 'vi_r_slam',
        x: target.x,
        y: target.y,
        radius: 95,
        color: p.themeColor.hex,
      });
    }
  }
}

export function startKnockback(
  _room: GameRoomContext,
  target: CombatUnit,
  fromX: number,
  fromY: number,
  distance: number,
  wallSlamPending: boolean,
  wallSlamBonusDmg: number,
  sourceId: string
): void {
  if (target.kind === 'structure') return;
  if (target.kind === 'player' && target.unstoppable) return;

  let dx = target.x - fromX;
  let dy = target.y - fromY;
  const len = Math.hypot(dx, dy);
  if (len < 0.01) {
    dx = 1;
    dy = 0;
  } else {
    dx /= len;
    dy /= len;
  }
  const speed = wallSlamPending ? 1150 : 650;
  target.knockback = {
    kind: 'knockback',
    startX: target.x,
    startY: target.y,
    targetX: target.x + dx * distance,
    targetY: target.y + dy * distance,
    dirX: dx,
    dirY: dy,
    maxDist: distance,
    traveled: 0,
    speed,
    elapsed: 0,
    maxDuration: distance / speed + 0.1,
    sourceId,
    wallSlamPending,
    wallSlamBonusDmg,
  };
}

export function updateUnitKnockback(
  room: GameRoomContext,
  unit: CombatUnit,
  dt: number
): void {
  if (unit.kind === 'structure' || !unit.knockback) return;
  const kb = unit.knockback;
  kb.elapsed += dt;

  const totalStep = Math.min(kb.speed * dt, kb.maxDist - kb.traveled);
  const subSteps = 4;
  const subStep = totalStep / subSteps;

  for (let i = 0; i < subSteps; i++) {
    const actual = sweepTerrain(room, unit.x, unit.y, kb.dirX, kb.dirY, subStep, unit.radius);
    unit.x += kb.dirX * actual;
    unit.y += kb.dirY * actual;
    kb.traveled += actual;
    if (actual < subStep - 0.0001) {
      unit.knockback = null;
      if (kb.wallSlamPending) {
        const attacker = kb.sourceId ? room.getUnit(kb.sourceId) : null;
        room.emitEffect({
          kind: 'vayne_wall_slam',
          x: unit.x,
          y: unit.y,
          radius: 56,
          color: '#fde047',
        });
        room.emitEffect({
          kind: 'text',
          x: unit.x,
          y: unit.y - 62,
          text: '钉墙眩晕 1.5s!',
          color: '#fbbf24',
        });
        applyCC(room, unit, 'stun', VAYNE_E.stunDuration, 0, kb.sourceId);
        applyDamage(room, attacker, unit, kb.wallSlamBonusDmg ?? 0, 'physical', 'skill');
      }
      return;
    }

  }

  if (kb.traveled >= kb.maxDist - 0.5 || kb.elapsed >= kb.maxDuration) {
    unit.knockback = null;
  }
}
