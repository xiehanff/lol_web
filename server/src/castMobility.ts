import type {PlayerEntity} from './types.js';
import type {SkillKey} from './protocol.js';
import type {ChampionId} from './champions.js';
import {isPantheonQCharging} from './pantheonSkills.js';

/** Instant buffs, toggles and movable stances retain the player's explicit order.
 * Actual windups, stationary channels and dashes remain authoritative. */
const MOBILE_CASTS:Partial<Record<ChampionId,readonly SkillKey[]>>={
  vayne:['R'],malphite:['W'],vi:['E'],blitzcrank:['W','E'],ahri:['W'],annie:['E'],ashe:['Q'],
  garen:['Q','W','E'],jinx:['Q'],leona:['Q','W'],masteryi:['E','R'],missfortune:['W'],morgana:['E','R'],
  braum:['E'],swain:['R'],tryndamere:['Q','W','R'],xinzhao:['Q'],akali:['W'],pantheon:['E'],talon:['Q','W','E','R'],janna:['Q','W','E'],
};
export function preservesWalkOnCast(id:ChampionId,skill:SkillKey):boolean{return MOBILE_CASTS[id]?.includes(skill)??false;}
export function castBlocksWalking(p:PlayerEntity):boolean{
  return p.anim==='cast'&&p.animTimer>0&&!isPantheonQCharging(p)&&!(p.castSkill&&preservesWalkOnCast(p.championId,p.castSkill));
}
