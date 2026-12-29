import type {SnapshotPlayer} from './protocol';
import {remainingSkillFraction} from './skillDurationIndicator.ts';

/** A separate cast bar is useful for delayed relocation, where a timer on
 * the skill icon alone does not tell the player when they will land. */
export function landingProgress(player:Pick<SnapshotPlayer,'championId'|'alive'|'skills'>):string{
  if(player.championId!=='pantheon')return '';
  const state=player.skills.R;
  const fraction=remainingSkillFraction(state,player.alive);
  if(fraction===undefined)return '';
  const remaining=Math.min(state.activeTimer!,state.activeDuration!);
  const seconds=(Math.ceil(remaining*10-1e-8)/10).toFixed(1);
  const pct=(fraction*100).toFixed(2);
  return `<div class="cast-progress" role="progressbar" aria-label="大荒星陨 落地倒计时" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${Math.round(fraction*100)}" aria-valuetext="${seconds} 秒"><div class="cast-progress-heading"><strong>大荒星陨 · 即将降落</strong><span>${seconds}s</span></div><div class="cast-progress-track"><div class="cast-progress-fill" style="width:${pct}%"></div></div></div>`;
}
