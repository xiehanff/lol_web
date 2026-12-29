/** Measure actual completed frame intervals, not smoothed simulation delta. */
export class FrameRateMeter {
  private start:number|undefined;
  private frames=0;
  reset():void{this.start=undefined;this.frames=0;}
  observe(now:number,hidden=false):number|undefined{
    if(hidden||!Number.isFinite(now)){this.reset();return undefined;}
    if(this.start===undefined||now<=this.start){this.start=now;this.frames=0;return undefined;}
    this.frames++;
    const elapsed=now-this.start;
    if(elapsed<500)return undefined;
    const fps=Math.round(this.frames*1000/elapsed);
    this.start=now;this.frames=0;
    return fps;
  }
}
