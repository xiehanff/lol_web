import {RemoteWalkBridge,type WalkContext} from './remoteWalkBridge';
export type Position = {x:number;y:number;z:number};
type Frame = {tick:number;points:Map<string,Position>};
const MAX_PLAYBACK_LAG_TICKS=12; // 400ms relative to the newest received authority
const HARD_REBASE_TICKS=24; // severe stalls: accuracy beats replaying old motion
// Distinguish real teleports/respawns from high-speed projectiles (e.g. 2000/s = 67/tick).
const isJump=(a:Position,b:Position,tickGap:number)=>
  Math.hypot(b.x-a.x,b.y-a.y)>Math.max(250,90*Math.max(1,tickGap));

// Remote snapshots normally render two ticks behind. Arrival jitter raises
// the interpolation buffer gradually (up to four ticks). Only stable visible
// ordinary hero walks can bridge a short buffer underrun; the clock never extrapolates.
export class PositionInterpolator {
  private frames:Frame[]=[];
  private walkBridge=new RemoteWalkBridge();
  private births=new Map<string,{tick:number;point:Position}>();
  private time:number|null=null;
  private jitterMs=0;
  private receivedAt?:number;
  get bridgingWalk():boolean{return this.walkBridge.active;}
  get playbackTick():number{return this.time??this.frames.at(-1)?.tick??0;}
  get targetDelayTicks():number{return Math.min(4,2+this.jitterMs/(1000/30));}
  push(tick:number, points:Map<string,Position>,receivedAt?:number,walkContext?:WalkContext):void {
    const last=this.frames.at(-1);
    if(last && tick<last.tick){this.frames=[];this.births.clear();this.time=null;this.receivedAt=undefined;this.jitterMs=0;}
    if(last&&tick>last.tick&&receivedAt!==undefined&&this.receivedAt!==undefined){
      const arrivalGap=receivedAt-this.receivedAt;
      if(arrivalGap>=2||arrivalGap<0){
        const variation=Math.abs(arrivalGap-(tick-last.tick)*1000/30);
        const target=Math.min(120,variation);
        const alpha=target>this.jitterMs?.28:.08;
        this.jitterMs+=alpha*(target-this.jitterMs);
      }
    }
    this.receivedAt=receivedAt;
    this.walkBridge.observe(tick,walkContext);
    if(this.frames.at(-1)?.tick===tick)this.frames.pop();
    const previous=this.frames.at(-1);
    const gap=previous?tick-previous.tick:1;
    for(const id of this.births.keys())if(!points.has(id))this.births.delete(id);
    for(const [id,point] of points){
      const prev=previous?.points.get(id);
      if(!prev||isJump(prev,point,gap)||this.births.get(id)?.tick===tick){
        this.births.set(id,{tick,point:{...point}});
        this.walkBridge.clear(id);
      }
    }
    this.frames.push({tick,points});
    // Keep about a second of history so a burst can be replayed rather than skipped.
    if(this.frames.length>32)this.frames.shift();
    if(this.time===null)this.time=tick-this.targetDelayTicks;
  }
  /** Returning from a suspended tab must not play old positions while
   * HUD, effects and hit testing are already using the latest snapshot. */
  resume():void{
    const latest=this.frames.at(-1);
    if(!latest)return;
    this.frames=[latest];this.births.clear();this.walkBridge.reset();this.time=latest.tick;this.receivedAt=undefined;this.jitterMs=0;
  }
  advance(dt:number, out:Map<string,Position>):void {
    const latest=this.frames.at(-1);
    if(!latest||this.time===null)return;
    const desired=latest.tick-this.targetDelayTicks;
    // Short bursts ease forward. Extreme gaps rebase near the live state
    // because hit testing and HP already use current authority. Medium gaps
    // skip only the excess history, bounding positional age at 400ms.
    const oldest=this.frames[0].tick;
    if(latest.tick-this.time>HARD_REBASE_TICKS){
      this.time=Math.max(oldest,desired);
      this.walkBridge.reset();
    }else{
      const rate=Math.max(.8,Math.min(1.8,1+(desired-this.time)*.12));
      this.time=Math.min(latest.tick,Math.max(oldest,latest.tick-MAX_PLAYBACK_LAG_TICKS,this.time+dt*30*rate));
    }
    const right=this.frames.findIndex(f=>f.tick>=this.time!);
    const b=this.frames[right<0?this.frames.length-1:right];
    const a=this.frames[Math.max(0,right<0?this.frames.length-2:right-1)];
    const t=b.tick===a.tick?1:Math.min(1,Math.max(0,(this.time-a.tick)/(b.tick-a.tick)));
    for(const [id,end] of latest.points){
      // Newly visible or teleported units hold their fresh origin until delayed
      // playback reaches that tick, preventing fast-projectile rewinds.
      const birth=this.births.get(id);
      if(birth){
        if(this.time<=birth.tick){
          out.set(id,{...birth.point});continue;
        }
        this.births.delete(id);
      }
      const from=a.points.get(id),to=b.points.get(id);
      const previous=out.get(id);
      if(!from||!to||isJump(from,to,b.tick-a.tick)){
        this.walkBridge.clear(id);out.set(id,{...end});continue;
      }
      let x=from.x+(to.x-from.x)*t,y=from.y+(to.y-from.y)*t,z=from.z+(to.z-from.z)*t;
      const atTail=this.time>=latest.tick;
      if((atTail||this.walkBridge.active)&&this.walkBridge.needsSample(id,atTail))({x,y,z}=this.walkBridge.sample(id,{x,y,z},dt,atTail));
      if(previous){previous.x=x;previous.y=y;previous.z=z;}
      else out.set(id,{x,y,z});
    }
    for(const id of out.keys())if(!latest.points.has(id))out.delete(id);
  }
}
