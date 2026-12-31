import type {SnapshotZone,SnapshotProjectile} from './protocol';
import {PROJECTILE_HEIGHT} from '../../server/src/projectilePlane';

export function isTalonParkedBlade(z:SnapshotZone):boolean{
  return z.visual==='talon_w_blade'||z.visual==='talon_r_blade';
}

type ParkedFrame={tick:number;zones:SnapshotZone[];early:{tick:number;zone:SnapshotZone;shotId:string}[]};
const parkedVisual=(visual:string|undefined)=>visual==='talon_w_out'?'talon_w_blade':visual==='talon_r_out'?'talon_r_blade':undefined;
function matchesTerminal(p:SnapshotProjectile,z:SnapshotZone,projected=false):boolean{
  if(p.endedAtTick===undefined||!p.ownerId||parkedVisual(p.visual)!==z.visual||p.ownerId!==z.ownerId)return false;
  if(Math.hypot(z.x-p.x,z.y-(projected?(z.visualHeight??PROJECTILE_HEIGHT):0)-p.y)>=1.5)return false;
  // A wall may put two blades at the same endpoint. Use their actual travel
  // headings where available, never a caster/target guess in fog.
  if(z.angle===undefined||Math.hypot(p.vx,p.vy)<1e-6)return true;
  const angle=Math.atan2(p.vy,p.vx),delta=Math.atan2(Math.sin(angle-z.angle),Math.cos(angle-z.angle));
  return Math.abs(delta)<.03;
}

/** Parked blades are the stationary part of an authoritative projectile path.
 * A snapshot may arrive at tick N while reporting the exact terminal at N-1.
 * If that same snapshot includes the newly created real zone, begin painting
 * it at its matched terminal tick, not at the coarser snapshot tick. */
export class TalonBladePlayback{
  private frames:ParkedFrame[]=[];
  reset():void{this.frames=[];}
  observe(tick:number,zones:SnapshotZone[],ends:readonly SnapshotProjectile[]=[]):void{
    const latest=this.frames.at(-1);
    if(latest&&tick<latest.tick)this.reset();
    const repeated=this.frames.at(-1)?.tick===tick?this.frames.pop():undefined;
    const current=zones.filter(isTalonParkedBlade),ids=new Set(current.map(z=>z.id));
    const known=new Set(this.frames.at(-1)?.zones.map(z=>z.id));
    const early=repeated?.early.filter(e=>ids.has(e.zone.id))
      .map(e=>({...e,zone:current.find(z=>z.id===e.zone.id)!}))??[];
    const used=new Set(early.map(e=>e.shotId));
    for(const z of current){
      if(known.has(z.id)||early.some(e=>e.zone.id===z.id))continue;
      const end=ends.find(p=>!used.has(p.id)&&p.endedAtTick!==undefined&&p.endedAtTick<tick&&matchesTerminal(p,z));
      if(end){used.add(end.id);early.push({tick:end.endedAtTick!,zone:z,shotId:end.id});}
    }
    this.frames.push({tick,zones:current,early});
    while(this.frames.length>16)this.frames.shift();
  }
  sample(tick:number):SnapshotZone[]{
    let index=this.frames.length-1;
    while(index>=0&&this.frames[index].tick>tick)index--;
    const base=this.frames[index]?.zones??[];
    let ids:Set<string>|undefined,out:SnapshotZone[]|undefined;
    for(let i=index+1;i<this.frames.length;i++)for(const e of this.frames[i].early){
      if(e.tick>tick)continue;
      ids??=new Set(base.map(z=>z.id));
      if(ids.has(e.zone.id))continue;
      ids.add(e.zone.id);(out??=[...base]).push(e.zone);
    }
    return out??base;
  }
  resume():void{
    const latest=this.frames.at(-1);
    this.frames=latest?[{...latest,early:[]}]:[];
  }
}

/** ProjectilePlayback shows its exact endpoint once. If the very same blade
 * has now parked, show the authored stationary body instead of two copies. */
export function parkedReplacesEndpoint(p:SnapshotProjectile,zones:readonly SnapshotZone[]):boolean{
  return zones.some(z=>matchesTerminal(p,z,true));
}

/** The return projectile has its exact authoritative launch point. Sparse
 * snapshots can still contain the earlier parked zone when the delayed
 * projectile timeline has already started to recall it. Suppress only that
 * same blade, not a nearby blade from a different cast or owner. */
export function returnReplacesParkedBlade(z:SnapshotZone,projectiles:readonly SnapshotProjectile[]):boolean{
  const visual=z.visual==='talon_w_blade'?'talon_w_return':z.visual==='talon_r_blade'?'talon_r_return':undefined;
  return !!visual&&projectiles.some(p=>p.visual===visual&&p.ownerId===z.ownerId&&(p.parkedBladeId!==undefined?p.parkedBladeId===z.id:
    !!p.launch&&Math.hypot(p.launch.x-z.x,p.launch.y-z.y)<.5));
}

/** A returning blade may start on the same tick as the outbound terminal.
 * Keep the first return image only; the public predecessor ID also works
 * while an opponent cannot see the previous launch metadata. */
export function returnReplacesOutboundEndpoint(p:SnapshotProjectile,visible:readonly SnapshotProjectile[]):boolean{
  if(p.endedAtTick===undefined||!['talon_w_out','talon_r_out'].includes(p.visual??''))return false;
  return visible.some(v=>v.previousProjectileId===p.id&&v.ownerId===p.ownerId);
}
