import type {BattleClientMessage} from './clientMessages';
import type {MapConfig,PredictionState,SnapshotPlayer,SnapshotStructure} from './protocol';
import type {Position} from './positionInterpolator';
import {clamp,clampWalkPoint,clearPath,type Point} from './movementGeometry';
type Pending={seq:number;target:Point|null;kind:'move'|'stop'|'other';age:number};
const UNCONFIRMED_LEAD=.12;
const CONFIRMED_LEAD=.25;
const STABLE_WALK_LEAD=.42;
const AUTHORITY_SNAP=90;
const MAX_FORCED_BLEND_TICKS=3;
const MAX_FORCED_GAP_TICKS=6;
const MAX_STABLE_GAP_TICKS=16;
const MAX_PREVIEW_DISTANCE=80;
const INPUT_TIMEOUT=.25;
const PATH_TOLERANCE=4;

/** Cosmetic prediction only for ordinary player-issued walking on clear ground.
 * Rapier collision, damage, attack following, casts and CC remain authoritative. */
export class LocalMovementPrediction {
  private pending?:Pending;
  private state?:PredictionState;
  private age=0;
  private shown?:Position;
  private lastAlive?:boolean;
  private lastAuthority?:Point;
  private lastTick?:number;
  private lastForced=false;
  private stableWalkTicks=0;
  expectedWalk=false;
  private direction?:number;
  private forcedFrom?:Position;
  private forcedTo?:Position;
  private forcedElapsed=0;
  private forcedDuration=1/30;
  private forcedEnding=false;
  reset():void{this.pending=undefined;this.state=undefined;this.shown=undefined;this.age=0;this.lastAlive=undefined;this.lastAuthority=undefined;this.lastTick=undefined;this.lastForced=false;this.stableWalkTicks=0;this.expectedWalk=false;this.direction=undefined;this.forcedFrom=this.forcedTo=undefined;this.forcedElapsed=0;this.forcedEnding=false;}
  input(data:BattleClientMessage,seq:number,me?:SnapshotPlayer|null):void{
    if(data.type==='cast'&&me?.skills[data.skill]?.moveWhileCasting||data.type==='cast_start'&&(me?.championId==='vi'||me?.championId==='pantheon'))return;
    if(data.type==='move'&&typeof data.x==='number'&&typeof data.y==='number'){
      this.pending={seq,target:{x:data.x,y:data.y},kind:'move',age:0};
    }else if(data.type==='stop')this.pending={seq,target:null,kind:'stop',age:0};
    else if(['attack','attack_move','cast','cast_start','cast_release','cast_summoner','dev_restore'].includes(String(data.type))){
      this.pending={seq,target:null,kind:'other',age:0};
    }
  }
  observe(state:PredictionState|undefined,ack:number,me:SnapshotPlayer,tick=(this.lastTick??0)+1):void{
    const prior=this.state;
    this.state=state;this.age=0;
    if(this.pending&&this.pending.seq<=ack)this.pending=undefined;
    const forced=forcedMotion(me),tickGap=Math.max(1,tick-(this.lastTick??tick));
    // A dash can begin, continue or land between received snapshots. Keep the
    // ordinary teleport threshold and bound catch-up to a short recovery window.
    const forcedGap=forced||this.lastForced?tickGap:1;
    const displacement=this.lastAuthority?Math.hypot(me.x-this.lastAuthority.x,me.y-this.lastAuthority.y):0;
    const stableWalk=state?.allowed&&prior?.allowed&&me.anim==='walk'&&!!state.target&&!!prior.target&&!!this.lastAuthority&&
      alignedDestination(this.lastAuthority,prior.target,state.target)&&
      alignedDestination(this.lastAuthority,state.target,me)&&
      displacement>0.1&&displacement<=me.stats.ms*tickGap/30+2;
    this.stableWalkTicks=stableWalk?Math.min(3,this.stableWalkTicks+1):0;
    const recoverableWalk=stableWalk&&tickGap<=MAX_STABLE_GAP_TICKS&&(!this.shown||Math.hypot(me.x-this.shown.x,me.y-this.shown.y)<=AUTHORITY_SNAP);
    const walkSnapLimit=recoverableWalk?Math.max(AUTHORITY_SNAP,me.stats.ms*tickGap/30+2):AUTHORITY_SNAP;
    const teleported=this.lastAuthority&&(forcedGap>MAX_FORCED_GAP_TICKS||
      displacement>walkSnapLimit*forcedGap);
    if(!me.alive||me.alive!==this.lastAlive||teleported){this.shown=position(me);this.forcedFrom=this.forcedTo=undefined;this.forcedEnding=false;}
    else if(!forced&&this.forcedEnding){
      // Repeated idle snapshots must not interrupt an unfinished landing segment.
      if(me.x!==this.forcedTo?.x||me.y!==this.forcedTo?.y||me.z!==this.forcedTo?.z){
        this.forcedFrom=this.forcedTo=undefined;this.forcedEnding=false;
      }
    }
    else if(forced||this.forcedTo){
      this.forcedEnding=!forced;
      // Preserve the unplayed time when another endpoint arrives midway,
      // rather than cramming a backlog into the next 33ms. No extrapolation.
      if(me.x!==this.forcedTo?.x||me.y!==this.forcedTo?.y||me.z!==this.forcedTo?.z){
        const remaining=this.forcedTo?Math.max(0,this.forcedDuration-this.forcedElapsed):0;
        this.forcedFrom=this.shown??position(me);this.forcedTo=position(me);this.forcedElapsed=0;
        this.forcedDuration=Math.min(MAX_FORCED_BLEND_TICKS/30,remaining+forcedGap/30);
      }
    }
    if(!me.alive||teleported||forced||!state?.allowed){this.pending=undefined;this.stableWalkTicks=0;}
    this.lastAlive=me.alive;this.lastAuthority={x:me.x,y:me.y};this.lastTick=tick;this.lastForced=forced;
  }
  advance(dt:number,me:SnapshotPlayer,map:MapConfig,structures:SnapshotStructure[]):Position{
    this.age+=dt;if(this.pending)this.pending.age+=dt;
    this.direction=undefined;this.expectedWalk=false;
    const state=this.state;
    // Local presentation never falls back to the remote interpolation buffer.
    // Forced displacements interpolate received endpoints; respawns and teleports snap.
    if(!me.alive){this.shown=position(me);return {...this.shown};}
    if(this.forcedFrom&&this.forcedTo){
      this.forcedElapsed+=dt;const t=this.forcedElapsed>=this.forcedDuration-1e-9?1:this.forcedElapsed/this.forcedDuration,a=this.forcedFrom,b=this.forcedTo;
      this.shown={x:a.x+(b.x-a.x)*t,y:a.y+(b.y-a.y)*t,z:a.z+(b.z-a.z)*t};
      if(t===1&&!forcedMotion(me)){this.forcedFrom=this.forcedTo=undefined;this.forcedEnding=false;}
      return {...this.shown};
    }
    if(forcedMotion(me)){this.shown=position(me);return {...this.shown};}
    if(!state||!state.allowed||this.pending?.kind==='other'){
      return this.settle(dt,me,structures);
    }
    const confirmedHorizon=this.stableWalkTicks>=3?STABLE_WALK_LEAD:CONFIRMED_LEAD;
    const sameWalk=!!this.pending?.target&&alignedDestination(me,state.target,this.pending.target);
    if(this.pending?.kind==='stop'||this.pending&&this.pending.age>INPUT_TIMEOUT&&!(sameWalk&&this.age>INPUT_TIMEOUT)){
      // A short pending stop feels immediate; when only the input ack is
      // late, follow fresh authority instead of freezing at the old preview.
      // With stale authority, retain a safe preview rather than rewind it.
      const old=this.shown??position(me);
      const safe=Math.hypot(old.x-me.x,old.y-me.y)<=MAX_PREVIEW_DISTANCE+.5&&clearPath(me,old,structures,me.radius);
      const shortStop=this.pending.kind==='stop'&&this.pending.age<=INPUT_TIMEOUT;
      if(safe&&(shortStop||this.age>INPUT_TIMEOUT)){
        this.shown=old;return {...old};
      }
      return this.settle(dt,me,structures);
    }
    const target=this.pending?.target??state.target;
    if(!target)return this.settle(dt,me,structures);
    const dest=clampWalkPoint(target,map,me.radius);
    const dx=dest.x-me.x,dy=dest.y-me.y,dist=Math.hypot(dx,dy);
    // Extend only an already confirmed ordinary walk during a packet stall.
    // Unconfirmed new directions keep the original 120ms horizon; authority, geometry
    // and an 80-unit cap always bound the visual offset. Only consecutive
    // observed strides qualify for the extended 420ms horizon.
    const lead=Math.min(this.pending&&!sameWalk?UNCONFIRMED_LEAD:confirmedHorizon,this.pending&&!sameWalk?this.pending.age:this.age+1/30);
    const travel=Math.min(dist,me.stats.ms*lead,MAX_PREVIEW_DISTANCE);
    const projected=dist<=6?{x:me.x,y:me.y,z:me.z}:{x:me.x+dx/dist*travel,y:me.y+dy/dist*travel,z:me.z};
    if(!clearPath(me,projected,structures,me.radius+6)){
      return this.settle(dt,me,structures);
    }
    this.expectedWalk=this.stableWalkTicks>=3&&dist>me.radius&&(!this.pending||sameWalk)&&
      clearPath(me,{x:me.x+dx/dist*Math.min(dist,me.radius),y:me.y+dy/dist*Math.min(dist,me.radius)},structures,me.radius+6);
    const old=this.shown??position(me);
    const along=dist>0?((old.x-me.x)*dx+(old.y-me.y)*dy)/dist:0;
    const lateral=dist>0?Math.abs((old.x-me.x)*dy-(old.y-me.y)*dx)/dist:Infinity;
    const maxLead=!this.pending||sameWalk?confirmedHorizon:UNCONFIRMED_LEAD;
    const cap=Math.min(dist,me.stats.ms*maxLead,MAX_PREVIEW_DISTANCE);
    // Integrate a continuous stride along the established path. Packet arrival
    // resets age and repeated clicks reset input age, but neither should reset
    // the visual walking velocity. Correct speed gently around the authority
    // target instead of repeatedly easing to a new point each snapshot.
    if(dist>6&&lateral<PATH_TOLERANCE&&along<=cap+.5&&clearPath(me,old,structures,me.radius+6)){
      const step=me.stats.ms*dt,correction=clamp((travel-along)*8*dt,-step*.30,step*.30);
      // Decelerate only toward the stale-preview limit, not on every new tick.
      const remaining=cap-along;
      const stride=this.age>.18?Math.min(step+correction,Math.max(0,remaining)*dt/.045):step+correction;
      const nextAlong=Math.max(along,Math.min(cap,along+stride));
      if(nextAlong-along<=.025){this.shown=old;return {...old};}
      const vx=dx/dist,vy=dy/dist,sideX=old.x-me.x-vx*along,sideY=old.y-me.y-vy*along,sideDecay=Math.exp(-10*dt);
      const goal={x:me.x+vx*nextAlong+sideX*sideDecay,y:me.y+vy*nextAlong+sideY*sideDecay,z:me.z};
      if(clearPath(old,goal,structures,me.radius)){
        this.shown=goal;if(nextAlong-along>.025)this.direction=Math.atan2(dy,dx);return {...goal};
      }
    }
    const oldIsSafe=along>travel&&along<=cap+.5&&lateral<PATH_TOLERANCE&&
      clearPath(me,old,structures,me.radius+6);
    // Burst delivery resets snapshot age repeatedly. Holding the last safe
    // position on the same straight path avoids forward/back rubber-banding.
    const goal=oldIsSafe?old:projected;
    // Retargeting may turn sharply around a tower. Never interpolate a
    // shortcut from the old preview through the obstacle to the new preview.
    if(!clearPath(old,goal,structures,me.radius))return this.settle(dt,me,structures);
    const error=Math.hypot(old.x-goal.x,old.y-goal.y);
    const t=correctionFraction(error,dt,me.stats.ms,28);
    this.shown={x:old.x+(goal.x-old.x)*t,y:old.y+(goal.y-old.y)*t,z:me.z};
    if(dist>6&&Math.hypot(this.shown.x-old.x,this.shown.y-old.y)>.025)this.direction=Math.atan2(dy,dx);
    return {...this.shown};
  }
  private settle(dt:number,me:SnapshotPlayer,structures:SnapshotStructure[]):Position{
    const old=this.shown??position(me),error=Math.hypot(me.x-old.x,me.y-old.y);
    // Do not interpolate a corrective path through a solid structure.
    const blocked=!clearPath(old,me,structures,me.radius);
    const t=blocked?1:correctionFraction(error,dt,me.stats.ms,22);
    this.shown={x:old.x+(me.x-old.x)*t,y:old.y+(me.y-old.y)*t,z:me.z};
    return {...this.shown};
  }
  pose(me:SnapshotPlayer):SnapshotPlayer{
    if(this.direction!==undefined){
      // Walking and a mobile cast can coexist. Do not hide a server-confirmed
      // cast pose merely because local movement was predicted this frame.
      if(me.anim==='cast'&&me.castSkill)return me;
      return {...me,anim:'walk',facing:this.direction};
    }
    if(this.pending?.kind==='stop'&&this.shown&&(this.pending.age<=INPUT_TIMEOUT||this.age>INPUT_TIMEOUT))return {...me,anim:'idle'};
    return me;
  }
}
function position(p:Position):Position{return {x:p.x,y:p.y,z:p.z};}
function forcedMotion(me:SnapshotPlayer):boolean{
  return me.anim==='dash'||!!me.dashKind||me.z>0||!!me.statuses?.some(s=>s.kind==='knockback'||s.kind==='knockup'||s.kind==='charm');
}
function correctionFraction(error:number,dt:number,speed:number,smooth:number):number{
  return error<.5?1:Math.min(1-Math.exp(-dt*smooth),Math.max(120,speed*2)*dt/error);
}
function alignedDestination(origin:Point,confirmed:Point|null,next:Point):boolean{
  if(!confirmed)return false;
  const ax=confirmed.x-origin.x,ay=confirmed.y-origin.y,ad=Math.hypot(ax,ay);
  const bx=next.x-origin.x,by=next.y-origin.y,bd=Math.hypot(bx,by);
  return ad>1e-3&&bd>1e-3&&(ax*bx+ay*by)/(ad*bd)>=0.95;
}
