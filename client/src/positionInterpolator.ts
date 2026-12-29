export type Position = {x:number;y:number;z:number};
type Frame = {tick:number;points:Map<string,Position>};
const MAX_PLAYBACK_LAG_TICKS=12; // 400ms relative to the newest received authority
const HARD_REBASE_TICKS=24; // severe stalls: accuracy beats replaying old motion

// Remote snapshots normally render two ticks behind. Arrival jitter raises
// the interpolation buffer gradually (up to four ticks), never extrapolates.
export class PositionInterpolator {
  private frames:Frame[]=[];
  private time:number|null=null;
  private jitterMs=0;
  private receivedAt?:number;
  get targetDelayTicks():number{return Math.min(4,2+this.jitterMs/(1000/30));}
  push(tick:number, points:Map<string,Position>,receivedAt?:number):void {
    const last=this.frames.at(-1);
    if(last && tick<last.tick){this.frames=[];this.time=null;this.receivedAt=undefined;this.jitterMs=0;}
    if(last&&tick>last.tick&&receivedAt!==undefined&&this.receivedAt!==undefined){
      const variation=Math.abs(receivedAt-this.receivedAt-(tick-last.tick)*1000/30);
      this.jitterMs+=.12*(Math.min(100,variation)-this.jitterMs);
    }
    this.receivedAt=receivedAt;
    if(this.frames.at(-1)?.tick===tick)this.frames.pop();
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
    this.frames=[latest];this.time=latest.tick;this.receivedAt=undefined;this.jitterMs=0;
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
    }else{
      const rate=Math.max(.8,Math.min(1.8,1+(desired-this.time)*.12));
      this.time=Math.min(latest.tick,Math.max(oldest,latest.tick-MAX_PLAYBACK_LAG_TICKS,this.time+dt*30*rate));
    }
    const right=this.frames.findIndex(f=>f.tick>=this.time!);
    const b=this.frames[right<0?this.frames.length-1:right];
    const a=this.frames[Math.max(0,right<0?this.frames.length-2:right-1)];
    const t=b.tick===a.tick?1:Math.min(1,Math.max(0,(this.time-a.tick)/(b.tick-a.tick)));
    for(const [id,end] of latest.points){
      const from=a.points.get(id),to=b.points.get(id);
      const previous=out.get(id);
      // Spawn/respawn and visibility transitions must never interpolate
      // across the entire map or render a no-longer-visible unit.
      if(!previous||!from||!to||Math.hypot(end.x-previous.x,end.y-previous.y)>250||Math.hypot(to.x-from.x,to.y-from.y)>250||Math.hypot(end.x-to.x,end.y-to.y)>250){
        out.set(id,{...end});continue;
      }
      previous.x=from.x+(to.x-from.x)*t;previous.y=from.y+(to.y-from.y)*t;previous.z=from.z+(to.z-from.z)*t;
    }
    for(const id of out.keys())if(!latest.points.has(id))out.delete(id);
  }
}
