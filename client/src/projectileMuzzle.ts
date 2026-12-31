import {freeMuzzle,freeProjectileRay,muzzleArtLead,PROJECTILE_HEIGHT,swainDemonMuzzle,malphiteQMuzzle} from '../../server/src/projectilePlane';
import type {ChampionId} from './protocol';
import type {PlaybackProjectile} from './projectilePlayback';
import {directionOf} from './heroArtFrames.ts';
import {vayneUltimateMuzzle} from './vayneUltimateMuzzles.ts';
import {rapidFireMuzzle,missFortuneMuzzle} from './rapidFireMuzzles.ts';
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
  leona:{side:[44,-30],down:[-37,-23],up:[41,-44]},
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
  lucian_aa:[27,-53],lucian_p:[27,-46],lucian_w:[32,-48],lucian_q:[34,-50],
  missfortune_aa:[32,-49],missfortune_q:[30,-49],
  ashe_aa:[33,-44],ashe_w:[27,-41],ashe_e:[18,-56],ashe_r:[35,-38],
  vayne_aa:[31,-46],vayne_e:[34,-47],jinx_aa:[32,-38],jinx_w:[32,-45],jinx_r:[39,-40],jinx_rocket_aa:[34,-40],
  lux_q:[42,-37],lux_w:[20,-44],lux_e_flight:[35,-38],lux_aa:[36,-35],
  ahri_q_out:[-1,-41],ahri_e:[22,-37],ahri_w:[9,-43],ahri_r:[34,-42],
  annie_q:[22,-35],blitz_hook:[42,-24],pantheon_q_throw:[51,-39],
  leesin_q:[32,-52],morgana_q:[28,-43],akali_e:[32,-45],veigar_q:[38,-31],
  veigar_r:[29,-40],swain_e:[24,-33],swain_e_out:[24,-33],syndra_r:[26,-46],maokai_e_flight:[20,-49],
};
// Front/back art is authored independently, not a mirror of the side pose.
const VERTICAL_BY_VISUAL:Readonly<Record<string,{down:Anchor;up:Anchor}>>={
  lucian_aa:{down:[12,-45],up:[35,-50]},lucian_p:{down:[12,-45],up:[35,-50]},
  lucian_w:{down:[16,-41],up:[-29,-48]},lucian_q:{down:[34,-49],up:[38,-51]},
  ashe_aa:{down:[29,-44],up:[-29,-44]},ashe_w:{down:[17,-51],up:[-22,-43]},ashe_r:{down:[35,-40],up:[-40,-40]},
  jinx_r:{down:[26,-27],up:[25,-54]},jinx_w:{down:[23,-28],up:[20,-48]},jinx_aa:{down:[21,-28],up:[20,-50]},
  vayne_aa:{down:[20,-40],up:[27,-59]},vayne_e:{down:[20,-40],up:[27,-59]},
};
const GROUND_PROJECTILES=new Set(['maokai_r','braum_r','syndra_e_sphere','janna_q']);
const DEFAULT={side:[25,-40],down:[10,-38],up:[11,-44]} as const;
export function muzzleAnchor(id:ChampionId,vx:number,vy:number,projectileId:string,dual=false,visual?:string,fallbackVisual?:string):{x:number;y:number}{
  const angle=Math.atan2(vy,vx);
  if(visual==='malphite_q')return malphiteQMuzzle(angle);
  if(visual==='swain_r_aa')return swainDemonMuzzle('AA',angle);
  const shared=visual&&freeMuzzle(visual,angle,visual==='lucian_r'?Number(projectileId.split('_').at(-1))%2:undefined);
  if(shared)return shared;
  if((id==='lucian'&&visual==='lucian_r')||(id==='missfortune'&&visual==='missfortune_r')){
    return rapidFireMuzzle(id,angle,Number(projectileId.split('_').at(-1))%2);
  }
  if(id==='maokai'&&visual==='maokai_e_flight'){
    const [x,y]=({down:[164,252],right:[288,212],up:[166,96],left:[25,207]} as const)[directionOf(angle)];
    return{x:(x/320-.5)*115,y:(y/320-.91)*115+4};
  }
  if(id==='annie'&&(visual==='annie_aa'||visual==='annie_q')){
    const tips=visual==='annie_q'?{down:[146,151],right:[181,154],up:[161,39],left:[112,153]}:{down:[146,151],right:[195,148],up:[161,39],left:[112,148]};
    const [x,y]=tips[directionOf(angle)];return{x:(x/320-.5)*92,y:(y/320-.91)*92+4};
  }
  if(id==='lux'&&(visual==='lux_aa'||visual==='lux_e_flight')){
    const tips=visual==='lux_aa'?{down:[164,145],right:[258,147],up:[160,32],left:[62,143]}:{down:[150,150],right:[242,149],up:[160,41],left:[65,145]};
    const [x,y]=tips[directionOf(angle)];return{x:(x/320-.5)*92,y:(y/320-.91)*92+4};
  }
  if(id==='veigar'&&(visual==='veigar_aa'||visual==='veigar_r')){
    const tips=visual==='veigar_r'?{down:[160,194],right:[251,191],up:[160,24],left:[39,190]}:{down:[160,209],right:[274,187],up:[160,26],left:[35,178]};
    const [x,y]=tips[directionOf(angle)];return{x:(x/320-.5)*92,y:(y/320-.91)*92+4};
  }
  if(id==='jinx'&&(visual==='jinx_aa'||visual==='jinx_rocket_aa')){
    const tips=visual==='jinx_aa'?{down:[161,181],right:[241,164],up:[161,28],left:[76,160]}:{down:[160,191],right:[254,173],up:[161,25],left:[55,167]};
    const [x,y]=tips[directionOf(angle)];return{x:(x/320-.5)*92,y:(y/320-.91)*92+4};
  }
  if(id==='lucian'&&['lucian_aa','lucian_p','lucian_q'].includes(visual??'')){
    const dir=directionOf(angle);
    const aa={down:[[139,166],[186,166]],right:[[307,132],[295,155]],up:[[146,31],[181,31]],left:[[19,141],[41,163]]};
    const r={down:[[121,150],[195,150]],right:[[287,133],[282,159]],up:[[139,18],[182,18]],left:[[29,132],[31,158]]};
    const q={down:[135,135],right:[280,129],up:[188,15],left:[7,131]};
    const hand=Number(projectileId.split('_').at(-1))%2===1?1:0;
    const [x,y]=visual==='lucian_q'?q[dir]:aa[dir][hand];
    return{x:(x/320-.5)*92,y:(y/320-.91)*92+4};
  }
  if(id==='ashe'&&['ashe_aa','ashe_q','ashe_e'].includes(visual??'')){
    const tips=visual==='ashe_e'?{down:[147,187],right:[260,182],up:[160,81],left:[59,180]}:{down:[172,199],right:[243,184],up:[159,10],left:[70,178]};
    const [x,y]=tips[directionOf(angle)];return{x:(x/320-.5)*115,y:(y/320-.91)*115+4};
  }
  if(id==='ahri'&&visual==='ahri_aa'){
    const [x,y]=({down:[169,141],right:[260.7,118],up:[164.7,42],left:[63.2,115]} as const)[directionOf(angle)];
    return{x:(x/320-.5)*92,y:(y/320-.91)*92+4};
  }
  if(id==='missfortune'&&(visual==='missfortune_aa'||visual==='missfortune_q'))return missFortuneMuzzle(visual,angle);
  const profile=MUZZLE_PROFILES[id]??DEFAULT,dir=directionOf(angle);
  if(id==='vayne'){const ultimate=vayneUltimateMuzzle(visual,dir);if(ultimate)return ultimate;}
  const side=dir==='left'||dir==='right',p=side?(SIDE_BY_VISUAL[visual??'']??SIDE_BY_VISUAL[fallbackVisual??'']??profile.side):(VERTICAL_BY_VISUAL[visual??'']?.[dir as 'down'|'up']??VERTICAL_BY_VISUAL[fallbackVisual??'']?.[dir as 'down'|'up']??(dir==='down'?profile.down:profile.up));
  const sign=dir==='left'?-1:1;
  const alternate=dual&&('dual' in profile)&&Number(projectileId.split('_').at(-1))%2===1?-1:1;
  return {x:p[0]*(side?sign:alternate),y:p[1]+(side&&dual&&alternate<0?5:0)};
}
/** Fixed launch metadata: free-aim rays start at the body center and follow the cursor
 *; artwork only determines an on-axis cosmetic lead; homing shots still aim at the target body.
 * Never change flight geometry after contact is discovered. */
const RETURNING=new Set(['lux_w_return','ahri_q_return','swain_e_return']);
const isGroundLanding=(visual:string)=>visual==='ashe_e'||visual==='lux_e_flight'||visual==='maokai_e_flight'||visual.startsWith('syndra_w_')&&visual.endsWith('_throw');
export function projectileLaunchFacing(p:PlaybackProjectile):number{return p.launch?.facing??Math.atan2(p.vy,p.vx);}
export function projectileVisualPoint(p:PlaybackProjectile,fallbackId:ChampionId|undefined,visibleHome?:{x:number;y:number}):PlaybackProjectile{
  const l=p.launch,id=l?.championId??fallbackId,visual=p.visual??p.kind;
  // Malphite Q is a targeted homing shot even though its snapshot records
  // the body launch height. Route it through the shared targeted height
  // transition (minions are lower than heroes); hidden launch metadata
  // still safely uses the public visual height.
  if(p.visualHeight!==undefined&&(visual!=='malphite_q'||!l?.fromCaster)){
    const facing=projectileLaunchFacing(p),angle=Math.hypot(p.vx,p.vy)>1e-6?Math.atan2(p.vy,p.vx):facing,hand=Number(p.id.split('_').at(-1))%2;
    const traveled=l?Math.hypot(p.x-l.x,p.y-l.y):Infinity;
    let lead=0;
    if(l?.fromCaster){
      lead=muzzleArtLead(visual,facing,angle,l.aimDistance??Infinity,visual==='lucian_r'?hand:undefined,p.visualHeight);
      // A short click can be inside the drawn weapon. Do not hide its
      // entire first flight segment while waiting to clear artwork.
      if((l.aimDistance??Infinity)<80)lead=0;

    }
    return {...p,x:p.x,y:p.y-p.visualHeight,
      ...(traveled+1<lead&&p.endedAtTick===undefined?{visualHidden:true}:{})};
  }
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
  if(l.fromCaster&&groundLanding){
    const span=Math.max(1,l.distance??Infinity),traveled=Math.hypot(p.x-l.x,p.y-l.y),t=Math.min(1,traveled/span);
    const speed=Math.hypot(p.vx,p.vy),vx=speed>1e-6?p.vx:Math.cos(angle),vy=speed>1e-6?p.vy:Math.sin(angle);
    const rate=traveled>1e-6?((p.x-l.x)*vx+(p.y-l.y)*vy)/traveled:Math.hypot(vx,vy);
    return {...p,y:p.y-PROJECTILE_HEIGHT*(1-t),vx,vy:vy+(t<1?PROJECTILE_HEIGHT*rate/span:0)};
  }
  if((l.fromCaster||delayedAA)&&!turret&&!minion&&!groundLanding&&!returning&&
    (p.kind==='hero_homing'||p.kind==='hero_aa'||p.kind==='vayne_aa'||p.kind==='vayne_e'||p.kind==='malphite_q')){
    // Targeted attacks follow center-to-target; only vertical body-plane
    // height can differ for a low minion or structure. Never lerp sideways
    // from an off-axis weapon tip into the target.
    const targetHeight=l.targetKind==='minion'?14:l.targetKind==='structure'?55:PROJECTILE_HEIGHT;
    const traveled=Math.hypot(p.x-l.x,p.y-l.y),span=Math.max(1,l.distance??Infinity);
    const t=Math.min(1,traveled/span),height=PROJECTILE_HEIGHT+(targetHeight-PROJECTILE_HEIGHT)*t;
    const anchorVisual=p.radius>6&&visual==='vayne_aa'?'vayne_e':p.radius>6&&visual==='vayne_r_aa'?'vayne_r_e':visual;
    const a=muzzleAnchor(id!,Math.cos(angle),Math.sin(angle),p.id,['lucian_p','lucian_aa','missfortune_aa'].includes(visual),anchorVisual,p.kind==='hero_aa'?id+'_aa':undefined);
    const lead=Math.min(span,Math.max(0,a.x*Math.cos(angle)+(a.y+PROJECTILE_HEIGHT)*Math.sin(angle)));
    const speed=Math.hypot(p.vx,p.vy),vx=speed>1e-6?p.vx:Math.cos(angle),vy=speed>1e-6?p.vy:Math.sin(angle),rate=traveled>1e-6?((p.x-l.x)*vx+(p.y-l.y)*vy)/traveled:Math.hypot(vx,vy);
    return {...p,y:p.y-height,vx,vy:vy-(t<1?(targetHeight-PROJECTILE_HEIGHT)*rate/span:0),
      ...(traveled+1<lead&&p.endedAtTick===undefined?{visualHidden:true}:{})};
  }
  // Server spawns turret shots at s.y - 38; -50 aligns launch with the turret laser at s.y - 88.
  let a=turret?{x:0,y:-50}:minion?{x:Math.cos(angle)*14,y:-15}:(returning||ricochet)?{x:0,y:-40}:muzzleAnchor(id!,Math.cos(angle),Math.sin(angle),p.id,['lucian_r','lucian_p','lucian_aa','missfortune_aa'].includes(visual),visual,p.kind==='hero_aa'?id+'_aa':undefined);
  // Old snapshots without a plane use a single full-flight interpolation.
  // Never change slope at a cursor or a newly discovered hit.
  if(returning&&l.returnOrigin&&id){
    const prior=l.returnOrigin,anchor=muzzleAnchor(id,Math.cos(prior.facing),Math.sin(prior.facing),p.id,false,prior.visual);
    const t=Math.min(1,prior.traveled/Math.max(1,prior.distance));
    a={x:anchor.x*(1-t),y:anchor.y+(-40-anchor.y)*t};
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


/** Jinx windup shares the exact committed authority ray. */
export function aimedMuzzleSegment(id:ChampionId,visual:string,x:number,y:number,angle:number,range:number,aimDistance:number){
  const ray=freeProjectileRay({x,y},visual,angle,aimDistance,range);
  if(ray){
    const lead=Math.min(ray.length,muzzleArtLead(visual,angle,ray.angle,aimDistance));
    const start={x:ray.x+ray.dx*lead,y:ray.y+ray.dy*lead-ray.height},end={x:ray.x+ray.dx*ray.length,y:ray.y+ray.dy*ray.length-ray.height};
    return {start,end,points:[start,end]};
  }
  const a=muzzleAnchor(id,Math.cos(angle),Math.sin(angle),visual,false,visual);
  const start={x:x+a.x,y:y+a.y},end={x:x+Math.cos(angle)*range,y:y+Math.sin(angle)*range-40};
  return {start,end,points:[start,end]};
}
