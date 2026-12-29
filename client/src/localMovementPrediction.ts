import type {MapConfig,PredictionState,SnapshotPlayer,SnapshotStructure} from './protocol';
import type {Position} from './positionInterpolator';
type Point={x:number;y:number};
type Pending={seq:number;target:Point|null;kind:'move'|'stop'|'other';age:number};
const MAX_LEAD=.12;
const AUTHORITY_SNAP=90;
const clamp=(v:number,min:number,max:number)=>Math.max(min,Math.min(max,v));

/** Cosmetic prediction only for ordinary player-issued walking on clear ground.
 * Rapier collision, damage, attack following, casts and CC remain authoritative. */
export class LocalMovementPrediction {
  private pending?:Pending;
  private state?:PredictionState;
  private age=0;
  private shown?:Position;
  private lastAlive?:boolean;
  private lastAuthority?:Point;
  private direction?:number;
  reset():void{this.pending=undefined;this.state=undefined;this.shown=undefined;this.age=0;this.lastAlive=undefined;this.lastAuthority=undefined;this.direction=undefined;}
  input(data:Record<string,unknown>,seq:number):void{
    if(data.type==='move'&&typeof data.x==='number'&&typeof data.y==='number'){
      this.pending={seq,target:{x:data.x,y:data.y},kind:'move',age:0};
    }else if(data.type==='stop')this.pending={seq,target:null,kind:'stop',age:0};
    else if(['attack','attack_move','cast','cast_start','cast_release','cast_summoner','dev_restore'].includes(String(data.type))){
      this.pending={seq,target:null,kind:'other',age:0};
    }
  }
  observe(state:PredictionState|undefined,ack:number,me:SnapshotPlayer):void{
    this.state=state;this.age=0;
    if(this.pending&&this.pending.seq<=ack)this.pending=undefined;
    const teleported=this.lastAuthority&&Math.hypot(me.x-this.lastAuthority.x,me.y-this.lastAuthority.y)>AUTHORITY_SNAP;
    const forced=forcedMotion(me);
    if(!me.alive||me.alive!==this.lastAlive||teleported||forced)this.shown=position(me);
    if(!me.alive||teleported||forced||!state?.allowed)this.pending=undefined;
    this.lastAlive=me.alive;this.lastAuthority={x:me.x,y:me.y};
  }
  advance(dt:number,me:SnapshotPlayer,map:MapConfig,structures:SnapshotStructure[]):Position{
    this.age+=dt;if(this.pending)this.pending.age+=dt;
    this.direction=undefined;
    const state=this.state;
    // Local presentation never falls back to the remote interpolation buffer.
    // Forced displacements, respawns and teleports use the new authoritative position.
    if(!me.alive||forcedMotion(me)){this.shown=position(me);return {...this.shown};}
    if(!state||!state.allowed||this.age>.25||this.pending?.kind==='other'||this.pending&&this.pending.age>.25){
      return this.settle(dt,me,structures);
    }
    if(this.pending?.kind==='stop'){
      this.shown??=position(me);return {...this.shown};
    }
    const target=this.pending?.target??state.target;
    if(!target)return this.settle(dt,me,structures);
    const dest={x:clamp(target.x,map.bridgeLeft+me.radius,map.bridgeRight-me.radius),
      y:clamp(target.y,map.bridgeTop+me.radius,map.bridgeBottom-me.radius)};
    const dx=dest.x-me.x,dy=dest.y-me.y,dist=Math.hypot(dx,dy);
    // Acknowledge frame is at most one tick behind normal playback. During a
    // packet gap, never advance beyond a 120ms bounded prediction horizon.
    const lead=Math.min(MAX_LEAD,this.pending?this.pending.age:this.age+1/30);
    const travel=Math.min(dist,me.stats.ms*lead);
    const projected=dist<=6?{x:me.x,y:me.y,z:me.z}:{x:me.x+dx/dist*travel,y:me.y+dy/dist*travel,z:me.z};
    if(structures.some(s=>s.alive&&segmentDistance(me,projected,s)<s.radius+me.radius+6)){
      return this.settle(dt,me,structures);
    }
    const old=this.shown??position(me);
    const error=Math.hypot(old.x-projected.x,old.y-projected.y);
    const t=error>AUTHORITY_SNAP?1:1-Math.exp(-dt*28);
    this.shown={x:old.x+(projected.x-old.x)*t,y:old.y+(projected.y-old.y)*t,z:me.z};
    if(dist>6&&Math.hypot(this.shown.x-old.x,this.shown.y-old.y)>.025)this.direction=Math.atan2(dy,dx);
    return {...this.shown};
  }
  private settle(dt:number,me:SnapshotPlayer,structures:SnapshotStructure[]):Position{
    const old=this.shown??position(me),error=Math.hypot(me.x-old.x,me.y-old.y);
    // Do not interpolate a corrective path through a solid structure.
    const blocked=structures.some(s=>s.alive&&segmentDistance(old,me,s)<s.radius+me.radius);
    const t=error<.5||error>AUTHORITY_SNAP||blocked?1:1-Math.exp(-dt*22);
    this.shown={x:old.x+(me.x-old.x)*t,y:old.y+(me.y-old.y)*t,z:me.z};
    return {...this.shown};
  }
  pose(me:SnapshotPlayer):SnapshotPlayer{
    if(this.direction!==undefined)return {...me,anim:'walk',facing:this.direction};
    if(this.pending?.kind==='stop'&&this.shown)return {...me,anim:'idle'};
    return me;
  }
}
function position(p:Position):Position{return {x:p.x,y:p.y,z:p.z};}
function forcedMotion(me:SnapshotPlayer):boolean{
  return me.anim==='dash'||!!me.dashKind||me.z>0||!!me.statuses?.some(s=>s.kind==='knockback'||s.kind==='knockup'||s.kind==='charm');
}
function segmentDistance(a:Point,b:Point,p:Point):number{
  const dx=b.x-a.x,dy=b.y-a.y,denom=dx*dx+dy*dy;
  const t=denom?clamp(((p.x-a.x)*dx+(p.y-a.y)*dy)/denom,0,1):0;
  return Math.hypot(a.x+dx*t-p.x,a.y+dy*t-p.y);
}
