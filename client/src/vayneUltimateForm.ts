import type {HeroPose} from './heroArt';
export type VayneUltimatePose=
  'vayneRIdle'|'vayneRWindup'|'vayneRAttack'|'vayneRRecover'|
  'vayneRWalk1'|'vayneRWalk2'|'vayneRWalk3'|'vayneRWalk4'|
  'vayneRCastQ'|'vayneRCastW'|'vayneRCastE'|'vayneRCastR'|
  'vayneRRoll1'|'vayneRDashQ'|'vayneRRoll2'|'vayneREmpoweredAttack';
const poses:Partial<Record<HeroPose,VayneUltimatePose>>={
  idle:'vayneRIdle',breathe:'vayneRIdle',windup:'vayneRWindup',attack:'vayneRAttack',
  recover:'vayneRRecover',walk1:'vayneRWalk1',walk2:'vayneRWalk2',walk3:'vayneRWalk3',walk4:'vayneRWalk4',
  castQ:'vayneRCastQ',castW:'vayneRCastW',castE:'vayneRCastE',castR:'vayneRCastR',
  roll1:'vayneRRoll1',dashQ:'vayneRDashQ',roll2:'vayneRRoll2',stagger:'vayneRRecover',
};
/** The existing snapshot active flag is authoritative; no client-maintained timer. */
export function vayneUltimatePose(pose:HeroPose,active:boolean):HeroPose{
  if(!active||pose==='death')return pose;
  return poses[pose]??'vayneRIdle';
}

/** Visual identity is stamped onto a shot at launch, not inferred from current form. */
export const isVayneUltimateBolt=(visual:string|undefined)=>visual==='vayne_r_aa'||visual==='vayne_r_e';
