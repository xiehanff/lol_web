import type {BattleClientMessage} from './clientMessages';
import type {SnapshotSummonerState,SummonerSlot} from './protocol';
import { canCastSummoner } from './summonerUi.ts';
import { projectHoveredBodyAim,type AimPoint,type BodyAimContext } from './aim';

/** A first-stage Snowball always uses the same body projection as its
 * preview. A directly hovered target may need a minimal fixed-ray correction.
 * It never becomes a target-id cast. */
export function summonerAimPoint(spell:SnapshotSummonerState|undefined,point:AimPoint,context?:BodyAimContext):AimPoint {
  return spell?.id==='snowball'&&!spell.markedCast?projectHoveredBodyAim(point,spell.geometry,context):point;
}

export function summonerCastPayload(
  slot:SummonerSlot,
  spell:SnapshotSummonerState|undefined,
  point:{x:number;y:number},
  enemy:{id:string;kind:'player'|'minion'|'structure'}|null,
):BattleClientMessage|null {
  if(!spell||!canCastSummoner(spell))return null;
  const base={type:'cast_summoner' as const,slot};
  if(spell.id==='ghost'||spell.id==='barrier')return base;
  if(spell.id==='snowball'&&spell.markedCast)return {...base,targetId:spell.markedCast.targetId};
  if(spell.id==='exhaust')return enemy?.kind==='player'?{...base,targetId:enemy.id}:null;
  if(!Number.isFinite(point.x)||!Number.isFinite(point.y))return null;
  return {...base,targetX:point.x,targetY:point.y};
}
