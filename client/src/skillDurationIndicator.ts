/** The HUD consumes only authoritative duration and remaining time. It never
 * estimates a skill's lifetime from cooldowns or from when a client first saw it. */
type TimedSkill={active?:boolean;activeTimer?:number;activeDuration?:number};
export function remainingSkillFraction(state:TimedSkill,alive=true):number|undefined{
  const {active,activeTimer:remaining,activeDuration:duration}=state;
  if(!alive||!active||remaining===undefined||duration===undefined||
    !Number.isFinite(remaining)||!Number.isFinite(duration)||remaining<=0||duration<=0)return;
  return Math.min(1,remaining/duration);
}

/** A normalized path preserves the same remaining fraction at every HUD size. */
export function skillDurationBorder(fraction:number|undefined):string{
  if(fraction===undefined||!Number.isFinite(fraction)||fraction<=0)return '';
  const value=Math.min(1,fraction),offset=((1-value)*100).toFixed(3);
  return `<svg class="skill-duration-border" viewBox="0 0 100 100" preserveAspectRatio="none" role="progressbar" aria-label="技能剩余持续时间" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${Math.round(value*100)}"><path d="M50 2 H98 V98 H2 V2 H50" pathLength="100" style="stroke-dashoffset:${offset}"/></svg>`;
}
