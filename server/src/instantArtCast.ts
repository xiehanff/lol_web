import type {GameRoomContext,PlayerEntity} from './types.js';
import type {SkillKey} from './protocol.js';

const visualSkills=['Q','W','E','R'] as const;
type ArtCast={skill:SkillKey;facing:number};

/** A snapshot-only pose for successful instant skills. Never alters movement,
 * attack timing, cast locks or the authoritative facing. */
export function setInstantArtCast(room:Pick<GameRoomContext,'time'>,p:PlayerEntity,skill:SkillKey,target?:{x:number;y:number}):void{
  p.heroState.instantArtCode=visualSkills.indexOf(skill)+1;
  p.heroState.instantArtUntil=room.time+.26;
  const x=(target?.x??p.x)-p.x,y=(target?.y??p.y)-p.y;
  p.heroState.instantArtFacing=Math.hypot(x,y)>.001?Math.atan2(y,x):p.facing;
}
export function instantArtCast(p:PlayerEntity,time:number):ArtCast|undefined{
  if(!p.alive||(p.heroState.instantArtUntil??0)<=time)return undefined;
  const skill=visualSkills[(p.heroState.instantArtCode??0)-1];
  return skill?{skill,facing:p.heroState.instantArtFacing??p.facing}:undefined;
}
