import {clampWalkPoint,clearPath} from './movementGeometry';
import type {Position} from './positionInterpolator';
import type {MapConfig,SnapshotPlayer,SnapshotStructure} from './protocol';

const MAX_LEAD_SECONDS=.20;
const MAX_LEAD_DISTANCE=36;
type Walker={point:Position;radius:number;speed:number;vx:number;vy:number;stable:number};
type Recovery={point:Position;vx:number;vy:number};
export type WalkContext={players:SnapshotPlayer[];localId:string|null;map:MapConfig;structures:SnapshotStructure[]};
const hardDisplaced=(p:SnapshotPlayer)=>p.anim==='dash'||!!p.dashKind||p.z>0||!!p.statuses?.some(s=>s.kind==='knockback'||s.kind==='knockup'||s.kind==='charm');
const ordinaryWalk=(p:SnapshotPlayer)=>p.alive&&p.anim==='walk'&&!hardDisplaced(p)&&!p.invisible&&!p.inBush&&!p.untargetable&&
  !p.statuses?.some(s=>['root','stun','knockup','knockback','charm'].includes(s.kind));

/** Only bridges short shortages of ordinary visible hero positions. All state,
 * visibility, hits, and the projectile clock continue to use authority. */
export class RemoteWalkBridge {
  private walkers=new Map<string,Walker>();
  private recoveries=new Map<string,Recovery>();
  private tick?:number;
  private context?:WalkContext;
  get active():boolean{return this.recoveries.size>0;}
  reset():void{this.walkers.clear();this.recoveries.clear();this.tick=undefined;this.context=undefined;}
  observe(tick:number,ctx:WalkContext|undefined):void{
    if(!ctx){this.reset();return;}
    if(this.tick!==undefined&&tick<=this.tick)this.reset();
    const elapsed=(tick-(this.tick??tick))/30;
    const next=new Map<string,Walker>();
    const visible=new Set<string>();
    for(const p of ctx.players){
      visible.add(p.id);
      if(p.id===ctx.localId||!ordinaryWalk(p)){if(!p.alive||hardDisplaced(p)||p.invisible||p.inBush||p.untargetable)this.recoveries.delete(p.id);continue;}
      const old=this.walkers.get(p.id);
      const vx=old&&elapsed>0?(p.x-old.point.x)/elapsed:0,vy=old&&elapsed>0?(p.y-old.point.y)/elapsed:0;
      const speed=Math.hypot(vx,vy),prevSpeed=old?Math.hypot(old.vx,old.vy):0;
      // Quantization may add one pixel per server tick; reject jumps, turns,
      // stopped movement and incomplete samples instead of guessing a route.
      const plausible=!!old&&elapsed<=.55&&speed>p.stats.ms*.50&&speed<=p.stats.ms+45&&
        (vx*Math.cos(p.facing)+vy*Math.sin(p.facing))/speed>.94;
      const aligned=plausible&&(!prevSpeed||(vx*old!.vx+vy*old!.vy)/(speed*prevSpeed)>.97);
      if(old&&!plausible&&Math.hypot(p.x-old.point.x,p.y-old.point.y)>p.stats.ms*Math.max(0,elapsed)+8)this.recoveries.delete(p.id);
      next.set(p.id,{point:{x:p.x,y:p.y,z:0},radius:p.radius,speed:p.stats.ms,vx:plausible?Math.cos(p.facing)*speed:0,vy:plausible?Math.sin(p.facing)*speed:0,stable:aligned&&elapsed<=.2?(old?.stable??0)+1:0});
    }
    for(const id of this.recoveries.keys())if(!visible.has(id))this.recoveries.delete(id);
    this.walkers=next;this.context=ctx;this.tick=tick;
  }
  clear(id:string):void{this.recoveries.delete(id);}
  needsSample(id:string,atTail:boolean):boolean{return this.recoveries.has(id)||(atTail&&(this.walkers.get(id)?.stable??0)>=2);}
  sample(id:string,base:Position,dt:number,atTail:boolean):Position{
    const ctx=this.context,w=this.walkers.get(id),recover=this.recoveries.get(id);
    if(!ctx||!recover&&(!atTail||!w||w.stable<2))return base;
    const old=recover?.point??base;
    const p=ctx.players.find(p=>p.id===id);
    if(!p||!p.alive)return base;
    // Severe backlog must not reintroduce unbounded lag after a timeline rebase.
    if(recover&&Math.hypot(old.x-base.x,old.y-base.y)>Math.max(60,p.stats.ms*.4)){this.clear(id);return base;}
    const stable=!!w&&w.stable>=2;
    const moving=!!w&&Math.hypot(w.vx,w.vy)>0;
    const speed=moving?Math.min(w.speed,Math.hypot(w.vx,w.vy)):p.stats.ms;
    let goal=base;
    if(moving&&w){
      const v=Math.hypot(w.vx,w.vy),ux=w.vx/v,uy=w.vy/v;
      const cap=stable?Math.min(MAX_LEAD_DISTANCE,speed*MAX_LEAD_SECONDS):0;
      const ahead=(old.x-base.x)*ux+(old.y-base.y)*uy;
      // Rejoin delayed interpolation gradually: never rewind a straight walk
      // just because a burst supplied samples older than the cosmetic preview.
      const same=!recover||(recover.vx*ux+recover.vy*uy)>.94;
      if(stable&&atTail||same&&ahead>.05){
        const travel=speed*dt*(stable&&atTail?1:.65);
        const distanceAlong=(old.x-w.point.x)*ux+(old.y-w.point.y)*uy;
        const step=stable&&atTail?Math.min(travel,Math.max(0,cap-distanceAlong)*dt/.04):travel;
        const next={x:old.x+ux*step,y:old.y+uy*step,z:0};
        const lead=(next.x-w.point.x)*ux+(next.y-w.point.y)*uy;
        const over=Math.min(step,Math.max(0,lead-cap));
        goal={x:next.x-ux*over,y:next.y-uy*over,z:0};
      }else{
        goal=approach(old,base,Math.max(1,speed*1.5)*dt);
      }
      const bounded=clampWalkPoint(goal,ctx.map,w.radius);
      // Do not invent a route around a tower or across a fog boundary.
      const error=Math.hypot(goal.x-w.point.x,goal.y-w.point.y);
      const lead=(goal.x-w.point.x)*ux+(goal.y-w.point.y)*uy;
      const safe=(lead<=0||error<=MAX_LEAD_DISTANCE+.1)&&goal.x===bounded.x&&goal.y===bounded.y&&clearPath(w.point,goal,ctx.structures,w.radius)&&clearPath(old,goal,ctx.structures,w.radius)&&
        !(ctx.map.bushes??[]).some(b=>segmentOverlapsBox(w.point,goal,b));
      if(!safe){this.recoveries.delete(id);return base;}
      if(Math.hypot(goal.x-base.x,goal.y-base.y)>.05){this.recoveries.set(id,{point:goal,vx:ux,vy:uy});return goal;}
    }else if(recover){
      // An authoritative stop/turn supersedes the predicted stride. No further
      // extrapolation, just a short bounded reconciliation (including CC).
      goal=approach(old,base,Math.max(120,p.stats.ms*2)*dt);
      if(clearPath(old,goal,ctx.structures,p.radius)&&Math.hypot(goal.x-base.x,goal.y-base.y)>.05){this.recoveries.set(id,{...recover,point:goal});return goal;}
    }
    this.recoveries.delete(id);return base;
  }
}
function approach(a:Position,b:Position,step:number):Position{
  const d=Math.hypot(b.x-a.x,b.y-a.y),t=d<=step||d===0?1:step/d;
  return {x:a.x+(b.x-a.x)*t,y:a.y+(b.y-a.y)*t,z:b.z};
}
// Conservative AABB overlap is intentional: near fog, prefer authority.
function segmentOverlapsBox(a:Position,b:Position,r:{x:number;y:number;w:number;h:number}):boolean{
  return Math.max(a.x,b.x)>=r.x&&Math.min(a.x,b.x)<=r.x+r.w&&Math.max(a.y,b.y)>=r.y&&Math.min(a.y,b.y)<=r.y+r.h;
}
