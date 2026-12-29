import type {Team,VfxEvent} from './protocol.js';
import type {GameRoomContext} from './types.js';

export interface EffectScope {
  subjectId?:string;
  public?:boolean;
}

const scopes=new WeakMap<VfxEvent,EffectScope>();

export function tagEffect(event:VfxEvent,scope?:EffectScope):void{
  if(scope)scopes.set(event,scope);
}

export function visibleEffectsForTeam(room:GameRoomContext,viewerTeam:Team):VfxEvent[]{
  if(room.matchState==='ended')return room.effects;
  return room.effects.filter(event=>{
    const scope=scopes.get(event);
    if(!scope||scope.public||!scope.subjectId)return true;
    const p=room.players.get(scope.subjectId);
    if(!p||!p.alive||p.team===viewerTeam)return true;
    return room.isEnemyVisibleToTeam(p,viewerTeam,true);
  });
}
