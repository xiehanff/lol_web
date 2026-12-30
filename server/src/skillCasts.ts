import {executeWithFollow} from './skillFollow.js';
import { heroKitFor } from './heroKits.js';
import {targetedCastRange} from './skillRules.js';
import { getSkillGeometry } from './champions.js';
import { castMalphite } from './malphiteSkills.js';
import type { SkillKey } from './protocol.js';
import type { GameRoomContext,PlayerEntity } from './types.js';
import { castVayne } from './vayneSkills.js';
import { releaseViQ } from './viCharge.js';
import { castVi } from './viSkills.js';

function executeCastInternal(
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
  // A held Q release must end the charge even if a control prevents the dash.
  if (p.championId === 'vi' && skill === 'Q' && p.viQCharging) {
    return releaseViQ(room, p, targetX ?? p.viQAimX, targetY ?? p.viQAimY);
  }

  const kit=heroKitFor(p.championId);
  if ((p.ccHardRemaining > 0 || p.silenceRemaining>0 || p.charm || p.knockback)&&!kit?.canCastWhileControlled?.(p,skill)) return false;
  if(p.rootRemaining>0&&(kit?.requiresMobility?.(p,skill)||getSkillGeometry(p.championId,skill)?.kind==='dash'||(p.championId==='xinzhao'&&skill==='E')||(p.championId==='vi'&&skill==='R')||(p.championId==='malphite'&&skill==='R')))return false;

  // Block most casts while dashing
  if (p.dash&&!kit?.canCastWhileControlled?.(p,skill)) return false;

  // Block other casts during Vi Q charge (except letting Q release above)
  if (p.viQCharging) return false;

  const rIdx = p.ranks[skill] - 1;
  const tx = targetX ?? p.x + Math.cos(p.facing) * 200;
  const ty = targetY ?? p.y + Math.sin(p.facing) * 200;

  // ===================== VAYNE =====================
  if (p.championId === 'vayne') return castVayne(room,p,skill,tx,ty,rIdx,targetId);

  // ===================== MALPHITE =====================
  if (p.championId === 'malphite') return castMalphite(room,p,skill,tx,ty,rIdx,targetId);

  // ===================== VI =====================
  if (p.championId === 'vi') return castVi(room,p,skill,tx,ty,rIdx,targetId);

  return kit?.cast(room,p,skill,tx,ty,rIdx,targetId)??false;
}

export function executeCast(room:GameRoomContext,p:PlayerEntity,skill:SkillKey,targetX?:number,targetY?:number,targetId?:string,fromPending=false):boolean{
  const requested=targetId?room.getUnit(targetId):null;
  const preferred=requested?.kind==='player'&&requested.team!==p.team&&requested.alive?requested.id:undefined;
  const targeted=!!preferred&&targetedCastRange(p,skill,preferred,room.time)>0;
  const ok=executeWithFollow(room,p,()=>executeCastInternal(room,p,skill,targetX,targetY,targetId,fromPending),skill,preferred,targeted);
  if(ok)for(const ally of room.players.values())if(ally.joined&&ally.alive)heroKitFor(ally.championId)?.onNearbyCast?.(room,ally,p,skill);
  return ok;
}
