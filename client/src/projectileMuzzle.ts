import type {ChampionId} from './protocol';
import type {PlaybackProjectile} from './projectilePlayback';
import {directionOf} from './heroArtFrames.ts';
type Anchor=readonly [number,number];
/** V2 four-direction weapon/hand anchors in world units from the foot pivot. */
export const MUZZLE_PROFILES:Partial<Record<ChampionId,{side:Anchor;down:Anchor;up:Anchor;dual?:boolean}>>={
  lucian:{side:[31,-51],down:[17,-43],up:[39,-48],dual:true},
  missfortune:{side:[31,-49],down:[17,-44],up:[32,-47],dual:true},
  vayne:{side:[35,-39],down:[12,-40],up:[18,-47]},
  ashe:{side:[36,-42],down:[10,-43],up:[14,-49]},
  jinx:{side:[39,-39],down:[10,-40],up:[19,-47]},
  lux:{side:[31,-49],down:[12,-45],up:[13,-50]},
  ahri:{side:[27,-43],down:[13,-41],up:[15,-46]},
  annie:{side:[24,-39],down:[11,-40],up:[12,-44]},
  blitzcrank:{side:[42,-24],down:[17,-38],up:[20,-44]},
  braum:{side:[30,-40],down:[10,-36],up:[12,-41]},
  pantheon:{side:[51,-39],down:[16,-43],up:[18,-49]},
  leesin:{side:[25,-40],down:[9,-39],up:[13,-45]},
  morgana:{side:[25,-46],down:[12,-43],up:[13,-48]},
  akali:{side:[31,-39],down:[11,-40],up:[15,-44]},
  syndra:{side:[28,-46],down:[12,-44],up:[16,-49]},
  veigar:{side:[25,-49],down:[10,-44],up:[13,-49]},
  swain:{side:[28,-45],down:[12,-43],up:[15,-50]},
  maokai:{side:[31,-40],down:[13,-39],up:[15,-44]},
  malphite:{side:[30,-36],down:[13,-35],up:[16,-43]},
  xinzhao:{side:[44,-40],down:[13,-39],up:[13,-46]},
};
const SIDE_BY_VISUAL:Readonly<Record<string,Anchor>>={
  lucian_aa:[27,-53],lucian_p:[27,-46],lucian_w:[32,-48],lucian_q:[34,-50],lucian_r:[36,-51],
  missfortune_aa:[32,-49],missfortune_q:[30,-49],missfortune_r:[26,-44],
  ashe_aa:[33,-44],ashe_w:[27,-41],ashe_e:[18,-56],ashe_r:[35,-38],
  vayne_aa:[31,-46],vayne_e:[34,-47],jinx_aa:[32,-38],jinx_w:[32,-45],jinx_r:[39,-40],jinx_rocket_aa:[34,-40],
  lux_q:[42,-37],lux_w:[20,-44],lux_e_flight:[35,-38],lux_aa:[36,-35],
  ahri_q_out:[-1,-41],ahri_e:[22,-37],ahri_w:[9,-43],ahri_r:[34,-42],
  annie_q:[22,-35],blitz_hook:[42,-24],braum_q:[24,-36],pantheon_q_throw:[51,-39],
  leesin_q:[32,-52],morgana_q:[28,-43],akali_e:[32,-45],veigar_q:[38,-31],
  veigar_r:[29,-40],swain_e:[24,-33],swain_e_out:[24,-33],syndra_r:[26,-46],maokai_e_flight:[20,-49],
};
// Front/back art is authored independently, not a mirror of the side pose.
const VERTICAL_BY_VISUAL:Readonly<Record<string,{down:Anchor;up:Anchor}>>={
  lucian_r:{down:[36,-47],up:[39,-50]},lucian_aa:{down:[12,-45],up:[35,-50]},lucian_p:{down:[12,-45],up:[35,-50]},
  lucian_w:{down:[16,-41],up:[-29,-48]},lucian_q:{down:[34,-49],up:[38,-51]},
  ashe_aa:{down:[29,-44],up:[-29,-44]},ashe_w:{down:[17,-51],up:[-22,-43]},ashe_r:{down:[35,-40],up:[-40,-40]},
  jinx_r:{down:[26,-27],up:[25,-54]},jinx_w:{down:[23,-28],up:[20,-48]},jinx_aa:{down:[21,-28],up:[20,-50]},
  vayne_aa:{down:[20,-40],up:[27,-59]},vayne_e:{down:[20,-40],up:[27,-59]},
};
const GROUND_PROJECTILES=new Set(['maokai_r','braum_r','syndra_e_sphere']);
const DEFAULT={side:[25,-40],down:[10,-38],up:[11,-44]} as const;
export function muzzleAnchor(id:ChampionId,vx:number,vy:number,projectileId:string,dual=false,visual?:string,fallbackVisual?:string):{x:number;y:number}{
  const profile=MUZZLE_PROFILES[id]??DEFAULT,dir=directionOf(Math.atan2(vy,vx));
  const side=dir==='left'||dir==='right',p=side?(SIDE_BY_VISUAL[visual??'']??SIDE_BY_VISUAL[fallbackVisual??'']??profile.side):(VERTICAL_BY_VISUAL[visual??'']?.[dir as 'down'|'up']??VERTICAL_BY_VISUAL[fallbackVisual??'']?.[dir as 'down'|'up']??(dir==='down'?profile.down:profile.up));
  const sign=dir==='left'?-1:1;
  const alternate=dual&&('dual' in profile)&&Number(projectileId.split('_').at(-1))%2===1?-1:1;
  return {x:p[0]*(side?sign:alternate),y:p[1]+(side&&dual&&alternate<0?5:0)};
}
/** Fixed launch metadata: free-aim rays are projected from the weapon
 * through the cursor point; homing shots still aim at the target body.
 * Never change flight geometry after contact is discovered. */
const RETURNING=new Set(['lux_w_return','ahri_q_return','swain_e_return']);
const isGroundLanding=(visual:string)=>visual==='ashe_e'||visual==='lux_e_flight'||visual==='maokai_e_flight'||visual.startsWith('syndra_w_')&&visual.endsWith('_throw');
export function projectileLaunchFacing(p:PlaybackProjectile):number{return p.launch?.facing??Math.atan2(p.vy,p.vx);}
export function projectileVisualPoint(p:PlaybackProjectile,fallbackId:ChampionId|undefined,visibleHome?:{x:number;y:number}):PlaybackProjectile{
  const l=p.launch,id=l?.championId??fallbackId,visual=p.visual??p.kind;
  const turret=p.kind==='turret_shot',minion=p.kind==='minion_shot',groundLanding=isGroundLanding(visual);
  if(GROUND_PROJECTILES.has(visual))return p;
  if(!l){
    // Fog hides launch metadata. A visible free-aim ray must remain at its
    // public authority coordinates instead of inventing a raised target.
    return p.kind!=='hero_skillshot'&&!turret&&!minion&&!groundLanding?{...p,y:p.y-40}:p;
  }
  if(!id&&!turret&&!minion)return p;
  const returning=RETURNING.has(visual);
  // A delayed AA can launch from the original weapon location after its
  // caster has moved (e.g. a dual shot). A ricochet is instead an elevated
  // secondary flight originating at the previous victim, not the caster.
  const delayedAA=p.kind==='hero_aa'&&!l.fromCaster;
  const ricochet=p.kind==='hero_homing'&&!l.fromCaster;
  if(!l.fromCaster&&!returning&&!turret&&!minion&&!delayedAA&&!ricochet)return p;
  const angle=projectileLaunchFacing(p);
  // Server spawns turret shots at s.y - 38; -50 aligns launch with the turret laser at s.y - 88.
  let a=turret?{x:0,y:-50}:minion?{x:Math.cos(angle)*14,y:-15}:(returning||ricochet)?{x:0,y:-40}:muzzleAnchor(id!,Math.cos(angle),Math.sin(angle),p.id,['lucian_r','lucian_p','lucian_aa','missfortune_aa'].includes(visual),visual,p.kind==='hero_aa'?id+'_aa':undefined);
  // The visible ray goes straight through the actual cursor, except for
  // degenerate direction-only clicks inside the muzzle envelope. Beyond
  // the cursor, a tiny C1 transition aligns back to the authority ray:
  // a full linear extension would descend below feet and cross dual guns.
  if(p.kind==='hero_skillshot'&&l.fromCaster&&!returning&&!groundLanding&&l.aimDistance!==undefined){
    const span=visualAimSpan(l.aimDistance,a),speed=Math.hypot(p.vx,p.vy),traveled=Math.hypot(p.x-l.x,p.y-l.y);
    const {factor,slope}=rayProjection(traveled,span,l.distance);
    const vx=speed>1e-6?p.vx:Math.cos(angle),vy=speed>1e-6?p.vy:Math.sin(angle);
    const rate=(speed||1)*slope;
    return {...p,x:p.x+a.x*factor,y:p.y+a.y*factor,vx:vx+a.x*rate,vy:vy+a.y*rate};
  }
  // A return is launched at the *same visual point* as the outgoing shot
  // ended, including early wall/contact termination. Only relative metadata
  // is needed; server withholds it when the original origin was hidden.
  if(returning&&l.returnOrigin&&id){
    const prior=l.returnOrigin,anchor=muzzleAnchor(id,Math.cos(prior.facing),Math.sin(prior.facing),p.id,false,prior.visual);
    const {factor}=rayProjection(prior.traveled,visualAimSpan(prior.aimDistance,anchor),prior.distance);
    a={x:anchor.x*factor,y:anchor.y*factor};
  }
  const height=l.targetKind==='minion'?-14:l.targetKind==='structure'?-55:-40;
  const b={x:0,y:groundLanding?0:height};
  // Use only the immutable launch range, never the later-discovered impact
  // distance (which would retroactively bend or jump the visible projectile).
  const dx=p.x-l.x,dy=p.y-l.y,traveled=Math.hypot(dx,dy);
  // Lux W homes back to a moving caster. Its gameplay maximum travel is a
  // failsafe, not a visual flight length. Compute blend from the visible
  // return target when available, otherwise use the initial return distance.
  const homingReturn=visual==='lux_w_return'&&l.aimDistance!==undefined;
  const remaining=homingReturn&&visibleHome?Math.hypot(p.x-visibleHome.x,p.y-visibleHome.y):undefined;
  const span=homingReturn?Math.max(1,remaining===undefined?l.aimDistance!:traveled+remaining):groundLanding?Math.max(l.distance??Infinity,1):Math.max(l.distance??Infinity,2*Math.hypot(b.x-a.x,b.y-a.y),1);
  const t=Math.min(1,traveled/span);
  const x=p.x+a.x+(b.x-a.x)*t,y=p.y+a.y+(b.y-a.y)*t;
  // Homing shots can turn; project velocity onto the radial launch progress
  // rather than using a line-only orientation correction.
  const speed=Math.hypot(p.vx,p.vy);
  const vx=speed>1e-6?p.vx:Math.cos(angle),vy=speed>1e-6?p.vy:Math.sin(angle);
  const progressRate=traveled>1e-6?(dx*vx+dy*vy)/traveled:Math.hypot(vx,vy);
  const factor=t<1?progressRate/span:0;
  return {...p,x,y,vx:vx+(b.x-a.x)*factor,vy:vy+(b.y-a.y)*factor};
}


/** Direction-only clicks inside the muzzle envelope do not define a stable
 * forward ray. No half-range clamp: medium-distance targets of long skills
 * retain their actual cursor, even if the skill can fly much farther. */
export function visualAimSpan(aimDistance:number,anchor:{x:number;y:number}):number{
  return Math.max(1,Number.isFinite(aimDistance)?aimDistance:0,2*Math.hypot(anchor.x,anchor.y));
}
const TAIL_BLEND=24;
function rayProjection(traveled:number,span:number,range:number|undefined):{factor:number;slope:number}{
  if(traveled<=span)return {factor:1-traveled/span,slope:-1/span};
  const length=Math.min(TAIL_BLEND,Math.max(0,(range??Infinity)-span));
  if(length<=0||traveled>=span+length)return {factor:0,slope:0};
  const u=(traveled-span)/length;
  // Hermite tail joins with matching derivative and settles to zero; because
  // span >= 2|anchor|, even the peak overshoot is < 1.8 world units.
  return {factor:-length/span*u*(1-u)**2,slope:-(1-u)*(1-3*u)/span};
}

/** Sample the common projection for a windup guide; no independent ray. */
export function aimedMuzzleSegment(id:ChampionId,visual:string,x:number,y:number,angle:number,range:number,aimDistance:number){
  const dx=Math.cos(angle),dy=Math.sin(angle),a=muzzleAnchor(id,dx,dy,visual,false,visual),span=visualAimSpan(aimDistance,a);
  const point=(d:number)=>{const {factor}=rayProjection(d,span,range);return {x:x+dx*d+a.x*factor,y:y+dy*d+a.y*factor};};
  const tail=Math.min(TAIL_BLEND,Math.max(0,range-span)),points=[point(0)];
  if(span<range){points.push(point(span));for(const t of [.25,.5,.75,1])points.push(point(span+tail*t));}
  points.push(point(range));
  return {start:points[0],end:points.at(-1)!,points};
}
