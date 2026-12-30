import {BUSHES} from './constants.js';
import {isUntargetable} from './heroKits.js';
import type {Team} from './protocol.js';
import type {CombatUnit,GameRoomContext,StructureEntity} from './types.js';

type Point={x:number;y:number;radius:number};
export function withinTurretRange(tower:StructureEntity,target:Point):boolean{
  return tower.alive&&tower.structureType==='turret'&&Math.hypot(target.x-tower.x,target.y-tower.y)<=tower.range+target.radius;
}
export function canTurretTarget(tower:StructureEntity,target:CombatUnit|null):target is Exclude<CombatUnit,StructureEntity>{
  return !!target&&target.alive&&target.team!==tower.team&&target.kind!=='structure'&&withinTurretRange(tower,target)&&
    (target.kind!=='player'||target.joined&&target.invisibleRemaining<=0&&!isUntargetable(target));
}
/** Turrets already acquire champions anywhere inside their advertised range.
 * Give their team matching bush vision instead of exposing a hidden targetId.
 * True invisibility and scouting marks remain separate player-level rules. */
export function bushVisibleToTeam(room:GameRoomContext,target:Point,team:Team):boolean{
  const bush=BUSHES.find(b=>target.x>=b.x&&target.x<=b.x+b.w&&target.y>=b.y&&target.y<=b.y+b.h);
  if(!bush)return true;
  for(const tower of room.structures.values())if(tower.team===team&&withinTurretRange(tower,target))return true;
  for(const ally of room.players.values())if(ally.joined&&ally.alive&&!ally.trainingDummy&&ally.team===team&&
    ally.x>=bush.x&&ally.x<=bush.x+bush.w&&ally.y>=bush.y&&ally.y<=bush.y+bush.h)return true;
  return false;
}
