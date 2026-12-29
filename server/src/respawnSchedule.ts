import {COMBAT_TUNING} from './champions.js';
/** Piecewise linear level scaling; endpoints are configured and shared by death and UI. */
export function respawnSeconds(level:number):number{
  const points=COMBAT_TUNING.respawnByLevel;
  if(level<=points[0].level)return points[0].seconds;
  for(let i=1;i<points.length;i++){const a=points[i-1],b=points[i];if(level<=b.level)return a.seconds+(b.seconds-a.seconds)*(level-a.level)/(b.level-a.level);}
  return points.at(-1)!.seconds;
}
