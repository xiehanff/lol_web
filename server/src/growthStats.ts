import {GROWTH_CAPS,GROWTH_WEIGHTS,growthOf} from './champions.js';
import type {CombatUnit,PlayerEntity} from './types.js';

export type GrowthEvent='kill'|'turretKill'|'assist'|'turretAssist';

/** The counters are the source of truth. Recomputing cannot stack the same award twice. */
export function growthPoints(p:PlayerEntity):number{
  return p.kills*GROWTH_WEIGHTS.kill+p.turretKills*GROWTH_WEIGHTS.turretKill+
    p.assists*GROWTH_WEIGHTS.assist+p.turretAssists*GROWTH_WEIGHTS.turretAssist;
}
export function participationStats(p:PlayerEntity){
  const g=growthOf(p.championId),points=growthPoints(p),lv=p.level-1;
  return {
    maxHp:g.perKill.maxHp*points,bonusAd:g.perKill.bonusAd*points,
    armor:g.perKill.armor*points,mr:g.perKill.mr*points,attackSpeedPct:g.perKill.attackSpeedPct*points,
    critChancePct:Math.min(GROWTH_CAPS.maxCritChancePct,g.perLevel.critChancePct*lv+g.perKill.critChancePct*points),
    abilityHaste:Math.min(GROWTH_CAPS.maxAbilityHaste,g.perLevel.abilityHaste*lv+g.perKill.abilityHaste*points),
    skillAmpPct:Math.min(GROWTH_CAPS.maxSkillAmpPct,g.perLevel.skillAmpPct*lv+g.perKill.skillAmpPct*points)
  };
}

/** Cooldowns are stored in base seconds. Haste advances only skill cooldown clocks. */
export function cooldownRate(p:PlayerEntity):number{return 1+p.stats.abilityHaste/100;}
export function cooldownSeconds(p:PlayerEntity,baseSeconds:number):number{return Math.max(0,baseSeconds)/cooldownRate(p);}
export function cooldownReductionPct(p:PlayerEntity):number{return 1-1/cooldownRate(p);}

/** Accumulated crit probability avoids streaky randomness. Tower hits neither crit nor spend charge. */
export function basicAttackDamage(p:PlayerEntity,target:CombatUnit,damage:number):{damage:number;critical:boolean}{
  if(target.kind==='structure')return{damage,critical:false};
  p.critProgress+=Math.min(1,Math.max(0,p.stats.critChancePct));
  if(p.critProgress>=1-1e-9){
    p.critProgress=Math.max(0,p.critProgress-1);
    return {damage:damage*GROWTH_CAPS.critDamageMultiplier,critical:true};
  }
  return{damage,critical:false};
}
export function amplifiedSkillDamage(attacker:CombatUnit|null,target:CombatUnit,raw:number,type:string,sourceTag:string):number{
  if(attacker?.kind!=='player'||target.kind==='structure'||type==='true'||!['skill','passive','summon','reflect'].includes(sourceTag))return raw;
  return raw*(1+attacker.stats.skillAmpPct);
}
