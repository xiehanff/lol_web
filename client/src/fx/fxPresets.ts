import {instantQVisualLine} from '../instantQVisualLine';
import {luxRVisualLine} from '../luxRVisualLine';
import type {SnapshotProjectile,SnapshotZone,VfxEvent} from '../protocol';

export const PARTICLE_BUDGET={low:120,medium:240,high:480} as const;
export type FxQuality=keyof typeof PARTICLE_BUDGET;

export const FX_PRESETS={
  frost:{life:[280,480],speed:[74,145],scale:[.65,1.5],alpha:1,spread:62,gravity:85},
  frostDust:{life:[150,310],speed:[32,78],scale:[.35,.9],alpha:.72,spread:78,gravity:22},
  shadow:{life:[240,420],speed:[25,70],scale:[.65,1.45],alpha:.85,spread:34,gravity:0},
  shadowSpark:{life:[160,310],speed:[40,92],scale:[.4,.85],alpha:.95,spread:39,gravity:0},
  solar:{life:[180,400],speed:[68,136],scale:[.48,1.15],alpha:1,spread:24,gravity:0},
  solarDust:{life:[140,290],speed:[32,78],scale:[.35,.8],alpha:.85,spread:32,gravity:0},
  hexSpark:{life:[140,300],speed:[56,112],scale:[.35,.94],alpha:1,spread:33,gravity:0},
  jinxSpark:{life:[150,330],speed:[55,130],scale:[.35,1.1],alpha:.95,spread:44,gravity:0},
  jinxEmber:{life:[220,440],speed:[46,101],scale:[.48,1.16],alpha:.88,spread:52,gravity:80},
  stoneChip:{life:[190,410],speed:[48,108],scale:[.4,1.0],alpha:.8,spread:28,gravity:90},
  leafChip:{life:[190,360],speed:[35,80],scale:[.35,.85],alpha:.8,spread:46,gravity:44},
  hexDebris:{life:[220,440],speed:[45,90],scale:[.5,1.1],alpha:.90,spread:38,gravity:110},
} as const;
export type FxPreset=keyof typeof FX_PRESETS;
export type FxPoint={x:number;y:number};
export type FxBounds={left:number;top:number;right:number;bottom:number};
export type FxEmission={preset:FxPreset;x:number;y:number;angle:number;count:number};
type ProjectilePose=Pick<SnapshotProjectile,'id'|'x'|'y'|'vx'|'vy'|'radius'|'visual'|'launch'|'visualHeight'>;

const TAU=Math.PI*2;
const deg=(r:number)=>r*180/Math.PI;
export function isVisibleFx(p:FxPoint,b:FxBounds,margin=48):boolean{
  return p.x>=b.left-margin&&p.x<=b.right+margin&&p.y>=b.top-margin&&p.y<=b.bottom+margin;
}
const emit=(preset:FxPreset,p:FxPoint,angle:number,count:number):FxEmission=>({preset,x:p.x,y:p.y,angle,count});

/** Emit only a suffix behind the rendered projectile, never a speculative path. */
export function projectileTrail(p:ProjectilePose):FxEmission[]{
  const velocity=Math.hypot(p.vx,p.vy);
  if(!velocity||!Number.isFinite(velocity)||p.radius<=0)return [];
  const dx=p.vx/velocity,dy=p.vy/velocity,back=deg(Math.atan2(-dy,-dx));
  const traveled=p.launch&&p.visualHeight!==undefined?Math.max(0,(p.x-p.launch.x)*dx+(p.y-p.launch.y+p.visualHeight)*dy):Infinity;
  const tailDistance=Math.min(p.radius*.74,traveled),tail={x:p.x-dx*tailDistance,y:p.y-dy*tailDistance};
  if(p.visual==='ezreal_r'||p.visual==='ezreal_w'||p.visual==='ezreal_e')return [emit('solar',tail,back,2),emit('solarDust',tail,back,2)];
  if(p.visual==='annie_q')return [emit('hexDebris',tail,back,1),emit('solarDust',tail,back,2)];
  if(p.visual==='braum_q')return [emit('frostDust',tail,back,2)];
  if(p.visual==='jinx_w')return [emit('jinxSpark',tail,back,2)];
  if(p.visual==='jinx_r'||p.visual==='jinx_rocket_aa')return [emit('jinxEmber',tail,back,2)];
  if(p.visual==='lux_q'||p.visual==='lux_e_flight')return [emit('solar',tail,back,2),emit('solarDust',tail,back,1)];
  if(p.visual==='lux_w'||p.visual==='lux_w_return')return [emit('solarDust',tail,back,2)];
  if(p.visual==='maokai_r')return [emit('leafChip',tail,back,2)];
  if(p.visual==='pantheon_q_throw')return [emit('solar',tail,back,2),emit('solarDust',tail,back,1)];
  if(p.visual==='syndra_e_sphere'||p.visual==='syndra_r'||p.visual?.startsWith('syndra_w_'))return [emit('shadow',tail,back,2),emit('shadowSpark',tail,back,1)];
  if(p.visual==='veigar_q'||p.visual==='veigar_r')return [emit('shadow',tail,back,2),emit('shadowSpark',tail,back,2)];
  if(p.visual==='morgana_q')return [
    emit('shadow',tail,back,3),emit('shadowSpark',tail,back,1),
  ];
  if(p.visual==='braum_r')return [
    emit('frostDust',tail,back,4),
  ];
  return [];
}
export function frostBurst(z:SnapshotZone):FxEmission[]{
  if(z.visual!=='braum_r_fissure'||z.radius<=0||z.duration<=0||z.remaining<z.duration-.35)return [];
  // Four small split crystal bursts staggered around the confirmed fissure.
  return Array.from({length:4},(_,i)=>{
    const a=i*TAU/4+.4, r=z.radius*.26;
    return emit(i%2?'frostDust':'frost',{x:z.x+Math.cos(a)*r,y:z.y+Math.sin(a)*r},deg(a),3);
  });
}
export function isSolarImpact(e:VfxEvent):boolean{
  return e.kind==='hero_line'&&e.visual==='lux_r'&&!e.telegraph&&Number.isFinite(e.x2)&&Number.isFinite(e.y2);
}
/** Sample along exactly the same orb-to-end axis as the visible beam.
 * No extra sparks from telegraphs. */
export function solarBurst(e:VfxEvent):FxEmission[]{
  if(!isSolarImpact(e)||!(e.radius&&e.radius>0))return [];
  const line=luxRVisualLine(e);if(!line)return [];
  const {dx,dy,length:len,start,angle}=line;
  const nx=-dy/len,ny=dx/len,heading=deg(angle);
  const n=Math.min(8,Math.max(2,Math.ceil(len/115)));
  return Array.from({length:n},(_,i)=>{
    const t=(i+.5)/n,side=i%2?1:-1;
    const p={x:start.x+dx*t+nx*side*e.radius!*.72,y:start.y+dy*t+ny*side*e.radius!*.72};
    return [emit('solar',p,heading+side*75,2),emit('solarDust',p,heading-side*58,1)];
  }).flat();
}

const viKinds=new Set<VfxEvent['kind']>(['vi_q_hit','vi_q_blocked','vi_w_proc','vi_e_cone','vi_r_slam','vi_shield']);
export function isViImpact(e:VfxEvent):boolean{
  return viKinds.has(e.kind)&&!e.telegraph&&Number.isFinite(e.x)&&Number.isFinite(e.y)&&Number.isFinite(e.radius)&&e.radius!>0;
}
/** Finite burst budget, source points drawn from the authoritative event.
 * Particle drift is decorative only; the existing Canvas geometry remains. */
export function viBurst(e:VfxEvent):FxEmission[]{
  if(!isViImpact(e))return [];
  const r=e.radius!;
  if(e.kind==='vi_e_cone'){
    const half=e.halfAngle??0,heading=e.angle??0;
    if(!(half>0)||!Number.isFinite(heading))return [];
    return Array.from({length:5},(_,i)=>{
      const angle=heading+(i/4*2-1)*half*.8;
      const p={x:e.x+Math.cos(angle)*r*.12,y:e.y+Math.sin(angle)*r*.12};
      return emit('hexSpark',p,deg(angle),3);
    });
  }
  const n=e.kind==='vi_r_slam'?8:e.kind==='vi_w_proc'?3:6;
  return Array.from({length:n},(_,i)=>{
    const angle=i*TAU/n;
    const p={x:e.x+Math.cos(angle)*r*.22,y:e.y+Math.sin(angle)*r*.22};
    return [emit('hexSpark',p,deg(angle),2),...(e.kind==='vi_shield'?[]:[emit('hexDebris',p,deg(angle),e.kind==='vi_r_slam'?2:1)])];
  }).flat();
}
function isAnnieImpact(e:VfxEvent):boolean{return (e.kind==='hero_cone'&&e.visual==='annie_w'||e.kind==='hero_area'&&['annie_q','annie_r'].includes(e.visual??''))&&!e.telegraph&&Number.isFinite(e.radius)&&e.radius!>0&&Number.isFinite(e.x)&&Number.isFinite(e.y);}
function annieBurst(e:VfxEvent):FxEmission[]{
 if(!isAnnieImpact(e))return [];const half=e.kind==='hero_cone'?e.halfAngle??0:Math.PI,heading=e.angle??0,n=e.visual==='annie_r'?8:6;
 if(!(half>0)||!Number.isFinite(heading))return [];
 return Array.from({length:n},(_,i)=>{const a=heading+(i+.5)/n*2*half-half;return emit(i%2?'solarDust':'hexDebris',{x:e.x+Math.cos(a)*e.radius!*.25,y:e.y-(e.visual==='annie_w'?40:0)+Math.sin(a)*e.radius!*.25},deg(a),2);});
}

const blitzKinds=new Set(['blitzcrank_p','blitzcrank_e','blitzcrank_r','blitzcrank_w']);
export function isBlitzImpact(e:VfxEvent){return e.kind==='hero_area'&&blitzKinds.has(e.visual??'')&&!e.telegraph&&Number.isFinite(e.x)&&Number.isFinite(e.y)&&Number.isFinite(e.radius)&&e.radius!>0;}
export function blitzBurst(e:VfxEvent):FxEmission[]{
  if(!isBlitzImpact(e))return [];
  const n=e.visual==='blitzcrank_r'?8:5;
  return Array.from({length:n},(_,i)=>{const a=i*TAU/n;return emit(e.visual==='blitzcrank_w'?'solarDust':'hexSpark',{x:e.x+Math.cos(a)*e.radius!*.18,y:e.y+Math.sin(a)*e.radius!*.18},deg(a),2);});
}

export function isBraumImpact(e:VfxEvent){return e.kind==='hero_area'&&['braum_p','braum_w','braum_e'].includes(e.visual??'')&&!e.telegraph&&Number.isFinite(e.x)&&Number.isFinite(e.y)&&Number.isFinite(e.radius)&&e.radius!>0;}
export function braumBurst(e:VfxEvent):FxEmission[]{
  if(!isBraumImpact(e))return [];
  const n=e.visual==='braum_p'?6:4;
  return Array.from({length:n},(_,i)=>{const a=i*TAU/n;return emit(i%2?'frost':'frostDust',{x:e.x+Math.cos(a)*e.radius!*.22,y:e.y+Math.sin(a)*e.radius!*.22},deg(a),2);});
}

export function isGarenImpact(e:VfxEvent):boolean{
 return e.kind==='hero_area'&&!!e.visual?.startsWith('garen_')&&!e.telegraph&&Number.isFinite(e.radius)&&e.radius!>0;
}
export function garenBurst(e:VfxEvent):FxEmission[]{
 if(!isGarenImpact(e))return [];
 return Array.from({length:6},(_,i)=>{
   const a=i*TAU/6,r=e.radius!*.72;
   return emit('solarDust',{x:e.x+Math.cos(a)*r,y:e.y+Math.sin(a)*r},deg(a),e.visual==='garen_r'?3:1);
 });
}

export function isJinxImpact(e:VfxEvent):boolean{
  return e.kind==='hero_area'&&['jinx_p','jinx_q','jinx_e','jinx_r'].includes(e.visual??'')&&!e.telegraph&&Number.isFinite(e.x)&&Number.isFinite(e.y)&&Number.isFinite(e.radius)&&e.radius!>0;
}
export function jinxBurst(e:VfxEvent):FxEmission[]{
  if(!isJinxImpact(e))return [];
  const r=e.radius!,n=e.visual==='jinx_r'?8:e.visual==='jinx_q'?5:4;
  return Array.from({length:n},(_,i)=>{
    const angle=i*TAU/n+.2,point={x:e.x+Math.cos(angle)*r*.27,y:e.y+Math.sin(angle)*r*.27};
    return [emit('jinxSpark',point,deg(angle),2),...(e.visual==='jinx_p'?[]:[emit('jinxEmber',point,deg(angle),1)])];
  }).flat();
}

export function isLeonaImpact(e:VfxEvent):boolean{
  return e.kind==='hero_area'&&['leona_p','leona_q','leona_w','leona_r'].includes(e.visual??'')&&!e.telegraph&&Number.isFinite(e.x)&&Number.isFinite(e.y)&&Number.isFinite(e.radius)&&e.radius!>0;
}
export function leonaBurst(e:VfxEvent):FxEmission[]{
  if(!isLeonaImpact(e))return [];
  const n=e.visual==='leona_r'?8:e.visual==='leona_w'?6:4;
  return Array.from({length:n},(_,i)=>{
    const a=i*TAU/n,r=e.radius!*.28,point={x:e.x+Math.cos(a)*r,y:e.y+Math.sin(a)*r};
    return emit('solar',point,deg(a),2);
  });
}

function isLuxImpact(e:VfxEvent):boolean{return e.kind==='hero_area'&&['lux_p','lux_e','lux_w'].includes(e.visual??'')&&!e.telegraph&&Number.isFinite(e.radius)&&e.radius!>0&&Number.isFinite(e.x)&&Number.isFinite(e.y);}
function luxAreaBurst(e:VfxEvent):FxEmission[]{
  if(!isLuxImpact(e))return [];
  const n=e.visual==='lux_e'?8:4;return Array.from({length:n},(_,i)=>{const a=i*TAU/n;return emit(e.visual==='lux_w'?'solarDust':'solar',{x:e.x+Math.cos(a)*e.radius!*.5,y:e.y+Math.sin(a)*e.radius!*.5},deg(a),2);});
}

const malphiteKinds=new Set(['malphite_e','malphite_r_impact','malphite_w_cone','malphite_shield_break']);
export function isMalphiteImpact(e:VfxEvent):boolean{return (malphiteKinds.has(e.kind)||e.kind==='hero_area'&&e.visual==='malphite_q_hit')&&!e.telegraph&&Number.isFinite(e.x)&&Number.isFinite(e.y)&&Number.isFinite(e.radius)&&e.radius!>0;}
export function malphiteBurst(e:VfxEvent):FxEmission[]{
  if(!isMalphiteImpact(e))return [];
  const half=e.kind==='malphite_w_cone'?e.halfAngle??0:Math.PI;
  if(half<=0)return [];
  const base=e.kind==='malphite_w_cone'?e.angle??0:0,n=e.kind==='malphite_r_impact'?8:6,r=e.radius!;
  return Array.from({length:n},(_,i)=>{const a=base-half+(i+.5)/n*half*2;return emit('stoneChip',{x:e.x+Math.cos(a)*r*.22,y:e.y+Math.sin(a)*r*.22},deg(a),e.kind==='malphite_r_impact'?3:2);});
}

export function isMaokaiImpact(e:VfxEvent){return e.kind==='hero_area'&&['maokai_q','maokai_w','maokai_e'].includes(e.visual??'')&&!e.telegraph&&Number.isFinite(e.x)&&Number.isFinite(e.y)&&Number.isFinite(e.radius)&&e.radius!>0;}
export function maokaiBurst(e:VfxEvent):FxEmission[]{
  if(!isMaokaiImpact(e))return [];
  const n=e.visual==='maokai_e'?8:5;
  return Array.from({length:n},(_,i)=>{const a=i*TAU/n;return emit('leafChip',{x:e.x+Math.cos(a)*e.radius!*.22,y:e.y+Math.sin(a)*e.radius!*.22},deg(a),2);});
}

export function isMorganaImpact(e:VfxEvent):boolean{
  return (e.kind==='hero_area'&&['morgana_p','morgana_q','morgana_e','morgana_r'].includes(e.visual??'')||e.kind==='hero_line'&&e.visual==='morgana_r')&&!e.telegraph&&Number.isFinite(e.x)&&Number.isFinite(e.y)&&Number.isFinite(e.radius)&&e.radius!>0;
}
export function morganaBurst(e:VfxEvent):FxEmission[]{
  if(!isMorganaImpact(e))return [];
  if(e.kind==='hero_line'){
    if(!Number.isFinite(e.x2)||!Number.isFinite(e.y2))return [];
    const dx=e.x2!-e.x,dy=e.y2!-e.y;
    return Array.from({length:6},(_,i)=>emit('shadowSpark',{x:e.x+dx*(i+1)/6,y:e.y+dy*(i+1)/6},deg(Math.atan2(dy,dx)),2));
  }
  const n=e.visual==='morgana_r'?8:e.visual==='morgana_p'?3:5;
  return Array.from({length:n},(_,i)=>{
    const a=i*TAU/n,r=e.radius!*.28,point={x:e.x+Math.cos(a)*r,y:e.y+Math.sin(a)*r};
    return emit('shadowSpark',point,deg(a)+(e.visual==='morgana_p'?180:0),2);
  });
}

export function isPantheonImpact(e:VfxEvent):boolean{
 return !!e.visual?.startsWith('pantheon_')&&!e.telegraph&&Number.isFinite(e.radius)&&e.radius!>0;
}
export function pantheonBurst(e:VfxEvent):FxEmission[]{
 if(!isPantheonImpact(e))return [];
 if(e.kind==='hero_line'){
  const line=instantQVisualLine(e),start=line?.start??e,dx=line?.dx??(e.x2??e.x)-e.x,dy=line?.dy??(e.y2??e.y)-e.y;
  if(!Number.isFinite(dx+dy))return [];
  return Array.from({length:5},(_,i)=>emit('solar',{x:start.x+dx*(i+.5)/5,y:start.y+dy*(i+.5)/5},deg(Math.atan2(dy,dx)),2));
 }
 const cone=e.kind==='hero_cone',h=cone?(e.halfAngle??0):Math.PI,a=cone?(e.angle??0):0;
 return Array.from({length:6},(_,i)=>{
   const d=a-h+2*h*(i+.5)/6,r=e.radius!*.62;
   return emit('solarDust',{x:e.x+Math.cos(d)*r,y:e.y+Math.sin(d)*r},deg(d),e.visual==='pantheon_r'?3:1);
 });
}

function isSyndraImpact(e:VfxEvent):boolean{return (e.kind==='hero_cone'&&e.visual==='syndra_e'||e.kind==='hero_area'&&['syndra_q','syndra_w'].includes(e.visual??''))&&!e.telegraph&&Number.isFinite(e.radius)&&e.radius!>0&&Number.isFinite(e.x)&&Number.isFinite(e.y);}
function syndraBurst(e:VfxEvent):FxEmission[]{
 if(!isSyndraImpact(e))return [];const half=e.kind==='hero_cone'?e.halfAngle??0:Math.PI,heading=e.angle??0,n=8;
 if(!(half>0)||!Number.isFinite(heading))return [];return Array.from({length:n},(_,i)=>{const a=heading+(i+.5)/n*2*half-half;return emit(i%2?'shadow':'shadowSpark',{x:e.x+Math.cos(a)*e.radius!*.25,y:e.y+Math.sin(a)*e.radius!*.25},deg(a),2);});
}

export function isTryndImpact(e:VfxEvent):boolean{
 return e.kind==='hero_area'&&!!e.visual?.startsWith('tryndamere_')&&!e.telegraph&&Number.isFinite(e.radius)&&e.radius!>0;
}
export function tryndBurst(e:VfxEvent):FxEmission[]{
 if(!isTryndImpact(e))return [];
 return Array.from({length:6},(_,i)=>{
   const a=i*TAU/6,r=e.radius!*.6;
   return emit(e.visual==='tryndamere_q'?'solarDust':'solar',{x:e.x+Math.cos(a)*r,y:e.y+Math.sin(a)*r},deg(a),2);
 });
}

function isVeigarImpact(e:VfxEvent):boolean{return e.kind==='hero_area'&&e.visual==='veigar_w'&&!e.telegraph&&Number.isFinite(e.radius)&&e.radius!>0&&Number.isFinite(e.x)&&Number.isFinite(e.y);}
function veigarBurst(e:VfxEvent):FxEmission[]{
 if(!isVeigarImpact(e))return [];return Array.from({length:8},(_,i)=>{const a=i*TAU/8;return emit(i%2?'shadow':'shadowSpark',{x:e.x+Math.cos(a)*e.radius!*.25,y:e.y+Math.sin(a)*e.radius!*.25},deg(a),2);});
}

export function isXinImpact(e:VfxEvent):boolean{
  return !!e.visual?.startsWith('xinzhao_')&&!e.telegraph&&Number.isFinite(e.x)&&Number.isFinite(e.y)&&Number.isFinite(e.radius)&&e.radius!>0;
}
export function xinBurst(e:VfxEvent):FxEmission[]{
  if(!isXinImpact(e))return [];
  const r=e.radius!;
  if(e.kind==='hero_line'){
    const dx=(e.x2??e.x)-e.x,dy=(e.y2??e.y)-e.y,l=Math.hypot(dx,dy);
    if(!Number.isFinite(l)||l<=0)return [];
    return Array.from({length:5},(_,i)=>emit('solar',{x:e.x+dx*(i+.5)/5,y:e.y-40+dy*(i+.5)/5},deg(Math.atan2(dy,dx))+(i%2?60:-60),2));
  }
  const cone=e.kind==='hero_cone',half=cone?(e.halfAngle??0):Math.PI,heading=cone?(e.angle??0):0;
  return Array.from({length:6},(_,i)=>{
    const a=heading-half+2*half*(i+.5)/6;
    return emit('solarDust',{x:e.x+Math.cos(a)*r*.6,y:e.y-(cone?40:0)+Math.sin(a)*r*.6},deg(a),3);
  });
}

const impactHandlers:readonly [((e:VfxEvent)=>boolean),((e:VfxEvent)=>FxEmission[])][]=[
  [isViImpact,viBurst],
  [isAnnieImpact,annieBurst],
  [isBlitzImpact,blitzBurst],
  [isBraumImpact,braumBurst],
  [isGarenImpact,garenBurst],
  [isJinxImpact,jinxBurst],
  [isLeonaImpact,leonaBurst],
  [isLuxImpact,luxAreaBurst],
  [isMalphiteImpact,malphiteBurst],
  [isMaokaiImpact,maokaiBurst],
  [isMorganaImpact,morganaBurst],
  [isPantheonImpact,pantheonBurst],
  [isSyndraImpact,syndraBurst],
  [isTryndImpact,tryndBurst],
  [isVeigarImpact,veigarBurst],
  [isXinImpact,xinBurst],
  [isSolarImpact,solarBurst],
];
export function isParticleImpact(e:VfxEvent):boolean{return impactHandlers.some(([matches])=>matches(e));}
export function impactBurst(e:VfxEvent):FxEmission[]{
  for(const [matches,burst] of impactHandlers)if(matches(e))return burst(e);
  return [];
}

/** Monotonic time cadence, one emission per visible projectile per interval;
 * no catch-up after frame stalls, no history for vanished/reused IDs. */
export class TrailCadence{
  private next=new Map<string,number>();
  allow(id:string,now:number,interval:number):boolean{
    if(now+1e-6<(this.next.get(id)??0))return false;
    this.next.set(id,now+interval);return true;
  }
  retain(live:Set<string>){for(const id of this.next.keys())if(!live.has(id))this.next.delete(id);}
  reset(){this.next.clear();}
}
