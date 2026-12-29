import type {BattleClientMessage} from './clientMessages';
import type { SnapshotSummonerState,SummonerSlot } from './protocol';
import { canCastSummoner } from './summonerUi.ts';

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
