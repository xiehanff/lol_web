import type {HeroPose} from './heroArt';
export type YiUltimatePose='yiRIdle'|'yiRWindup'|'yiRAttack'|'yiRRecover'|'yiRWalk1'|'yiRWalk2'|'yiRWalk3'|'yiRWalk4'|'yiRCastQ'|'yiRCastW'|'yiRCastE'|'yiRCastR';
const poses:Partial<Record<HeroPose,YiUltimatePose>>={
  idle:'yiRIdle',breathe:'yiRIdle',windup:'yiRWindup',attack:'yiRAttack',recover:'yiRRecover',
  walk1:'yiRWalk1',walk2:'yiRWalk2',walk3:'yiRWalk3',walk4:'yiRWalk4',
  castQ:'yiRCastQ',dashQ:'yiRCastQ',castE:'yiRCastE',castR:'yiRCastR',stagger:'yiRIdle',
};
/** R pose follows only the server flag. Meditation has visual priority and
 * uses its independently authored upright sword in either form. */
export function yiUltimatePose(pose:HeroPose,active:boolean):HeroPose{
  if(!active||pose==='death'||pose==='castW')return pose;
  return poses[pose]??(pose.startsWith('yiR')?pose:'yiRIdle');
}
