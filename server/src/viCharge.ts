import {
  VI_Q
} from './champions.js';
import { getSkillManaCost } from './skillRules.js';
import {cancelFollow} from './skillFollow.js';
import { resetBasicAttack } from './combatStats.js';
import type { GameRoomContext,PlayerEntity } from './types.js';

export function startViQCharge(
  room: GameRoomContext,
  p: PlayerEntity,
  aimX: number,
  aimY: number
): boolean {
  if (!p.alive || room.matchState==='ended' || p.championId !== 'vi' || p.ranks.Q <= 0 || !Number.isFinite(aimX) || !Number.isFinite(aimY)) return false;
  if (p.ccHardRemaining > 0 || p.silenceRemaining>0 || p.rootRemaining>0 || p.charm || p.knockback || p.dash) return false;
  if (p.viQCharging) {
    // Second tap fires Q immediately
    return releaseViQ(room, p, aimX, aimY);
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
  p.aaWindupTargetId = null;
  p.aaEmpoweredSnapshot = false;
  return true;
}

/** A valid release blocked by control ends charging without granting a dash
 * or an attack reset. Use the existing interruption refund and cooldown. */
export function interruptViQCharge(room:GameRoomContext,p:PlayerEntity,showEffect=true):void{
  if(!p.viQCharging||p.ranks.Q<=0)return;
  p.viQCharging=false;p.viQChargeElapsed=0;
  cancelFollow(p);
  p.mp=Math.min(p.stats.maxMp,p.mp+VI_Q.mana[p.ranks.Q-1]*VI_Q.interruptedManaRefund);
  p.cooldowns.Q=VI_Q.interruptedCooldown;
  if(showEffect)room.emitEffect({kind:'text',x:p.x,y:p.y-48,text:'蓄力打断!',color:'#f87171'},{subjectId:p.id});
}

export function releaseViQ(
  room: GameRoomContext,
  p: PlayerEntity,
  aimX: number,
  aimY: number
): boolean {
  if (!p.alive || room.matchState==='ended' || p.championId !== 'vi' || p.ranks.Q<=0 || !p.viQCharging ||
      !Number.isFinite(aimX) || !Number.isFinite(aimY)) return false;
  if(p.rootRemaining>0||p.silenceRemaining>0||p.ccHardRemaining>0||p.charm||p.knockback||p.dash){
    interruptViQCharge(room,p);return false;
  }
  const rIdx = p.ranks.Q - 1;
  const ratio = Math.max(0,Math.min(1, p.viQChargeElapsed / VI_Q.maxPowerTime));
  p.viQCharging = false;
  p.viQChargeElapsed = 0;
  p.cooldowns.Q = VI_Q.cd[rIdx];

  const dxAim=aimX-p.x,dyAim=aimY-p.y;
  const angle=Math.hypot(dxAim,dyAim)<.01?p.facing:Math.atan2(dyAim,dxAim);
  const dx=Math.cos(angle),dy=Math.sin(angle);
  p.facing=angle;
  // Pay the AA reset only on the committed release. Charging, interruption
  // and rejected/malformed releases must never grant a fresh basic attack.
  resetBasicAttack(p);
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
    maxDuration: dist / VI_Q.dashSpeed + VI_Q.dashTimeGrace,
    chargeRatio: ratio,
    hitIds: new Set<string>(),
  };
  p.anim = 'dash';
  return true;
}
