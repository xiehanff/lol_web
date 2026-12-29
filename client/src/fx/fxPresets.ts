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
} as const;
export type FxPreset=keyof typeof FX_PRESETS;
export type FxPoint={x:number;y:number};
export type FxBounds={left:number;top:number;right:number;bottom:number};
export type FxEmission={preset:FxPreset;x:number;y:number;angle:number;count:number};
type ProjectilePose=Pick<SnapshotProjectile,'id'|'x'|'y'|'vx'|'vy'|'radius'|'visual'>;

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
  const tail={x:p.x-dx*p.radius*.74,y:p.y-dy*p.radius*.74};
  if(p.visual==='morgana_q')return [
    emit('shadow',tail,back,3),emit('shadowSpark',tail,back,1),
  ];
  if(p.visual==='braum_r')return [
    emit('frost',tail,back,2),emit('frostDust',tail,back,2),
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
/** Sample sparks along the *server* beam segment. The existing renderer still
 * draws its authoritative outline and core. No extra sparks from telegraphs. */
export function solarBurst(e:VfxEvent):FxEmission[]{
  if(!isSolarImpact(e)||!(e.radius&&e.radius>0))return [];
  const dx=e.x2!-e.x,dy=e.y2!-e.y,len=Math.hypot(dx,dy);
  if(!len||!Number.isFinite(len))return [];
  const nx=-dy/len,ny=dx/len,heading=deg(Math.atan2(dy,dx));
  const n=Math.min(8,Math.max(2,Math.ceil(len/115)));
  return Array.from({length:n},(_,i)=>{
    const t=(i+.5)/n,side=i%2?1:-1;
    const p={x:e.x+dx*t+nx*side*e.radius!*.72,y:e.y+dy*t+ny*side*e.radius!*.72};
    return [emit('solar',p,heading+side*75,2),emit('solarDust',p,heading-side*58,1)];
  }).flat();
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
