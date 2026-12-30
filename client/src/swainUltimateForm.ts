import type {HeroPose} from './heroArt';
const hover=['demonWalk1','demonWalk2','demonWalk3','demonWalk4'] as const;
const poses:Partial<Record<HeroPose,HeroPose>>={
 idle:'demonIdle',breathe:'demonIdle',windup:'demonWindup',attack:'demonAttack',recover:'demonRecover',
 walk1:hover[0],walk2:hover[1],walk3:hover[2],walk4:hover[3],
 castQ:'demonCastQ',castW:'demonCastW',castE:'demonCastE',castR:'demonCastR',stagger:'demonStagger',
};
/** The authoritative R flag alone selects the independent form. Slow idle
 * hover shares the continuous wing loop with locomotion; no local timer. */
export function swainUltimatePose(pose:HeroPose,active:boolean,idlePhase=0):HeroPose{
 if(!active||pose==='death')return pose;
 if(pose==='idle'||pose==='breathe')return hover[((idlePhase%4)+4)%4];
 return poses[pose]??'demonIdle';
}
export function swainDemonSpriteScale(pose:HeroPose):number{return pose.startsWith('demon')?1.2:1;}
