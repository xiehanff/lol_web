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
  skillNumber,
  getSkillGeometry
} from './champions.js';
import {heroKitFor} from './heroKits.js';
import xin from './config/xinzhao.json' with {type:'json'};
import type { SkillKey } from './protocol.js';
import type { PlayerEntity } from './types.js';

export function markedCastRange(p:PlayerEntity,skill:SkillKey,now:number){
  if(p.championId!=='xinzhao'||skill!=='E')return undefined;
  for(const [targetId,expires] of p.heroMarks){
    if(expires>now)return {targetId,range:xin.skills.E.params.range*xin.skills.E.params.markedRangeMultiplier};
  }
  return undefined;
}

export function targetedCastRange(p: PlayerEntity, skill: SkillKey, targetId:string|undefined, now:number): number {
  const state=heroKitFor(p.championId)?.skillState?.(p,skill);
  const geometry = state?.geometry??getSkillGeometry(p.championId, skill);
  const mark=state?.markedCast??markedCastRange(p,skill,now);
  if(mark&&mark.targetId===targetId)return mark.range;
  return geometry?.kind === 'target' ? geometry.range : 0;
}

export function prepareTargetCast(p: PlayerEntity): void {
  p.attackTargetId = null;
  p.attackMoveTarget = null;
  p.aaWindup = 0;
  p.aaWindupTargetId = null;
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
  if(p.championId!=='vi')return skillNumber(p.championId,skill,'mana',idx);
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
  if(p.championId!=='vi')return skillNumber(p.championId,skill,'cd',idx);
  if (skill === 'Q') return VI_Q.cd[idx];
  if (skill === 'E') return VI_E.rechargeCd[idx];
  if (skill === 'R') return VI_R.cd[idx];
  return 0;
}
