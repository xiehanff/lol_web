// A monotonic fixed-step clock. Long host stalls must not cause unbounded
// catch-up work or send bursts of redundant snapshots.
export class FixedTickClock {
  private previous:number;
  private debt=0;
  droppedMs=0;
  private maxWakeGapMs=0;
  private maxWakeAtMs=0;
  private catchupBatches=0;
  constructor(private readonly stepMs:number,now:number,private readonly maxSteps=4){this.previous=now;}
  advance(now:number):number{
    const elapsed=Math.max(0,now-this.previous);this.previous=now;
    if(elapsed>this.maxWakeGapMs){this.maxWakeGapMs=elapsed;this.maxWakeAtMs=Date.now();}
    const total=this.debt+elapsed,limit=this.stepMs*this.maxSteps;
    this.droppedMs+=Math.max(0,total-limit);
    this.debt=Math.min(total,limit);
    const steps=Math.min(this.maxSteps,Math.floor((this.debt+1e-7)/this.stepMs));
    this.debt=Math.max(0,this.debt-steps*this.stepMs);
    if(steps>1)this.catchupBatches++;
    return steps;
  }
  nextDelayMs(now:number):number{
    const pending=this.debt+Math.max(0,now-this.previous);
    return Math.max(1,Math.ceil(this.stepMs-pending));
  }
  takeWindow(){const result={maxWakeGapMs:Number(this.maxWakeGapMs.toFixed(2)),catchupBatches:this.catchupBatches,maxWakeAtMs:this.maxWakeAtMs};this.maxWakeGapMs=this.maxWakeAtMs=0;this.catchupBatches=0;return result;}
}
export class TickMetrics {
  private samples:number[]=[];
  private index=0;
  private windowIndex=0;
  record(ms:number):void{this.samples[this.index++%300]=ms;}
  summary(){return this.summarize([...this.samples]);}
  takeWindow(){
    const first=Math.max(this.windowIndex,this.index-this.samples.length),values:number[]=[];
    for(let i=first;i<this.index;i++)values.push(this.samples[i%300]);
    this.windowIndex=this.index;return this.summarize(values);
  }
  private summarize(values:number[]){
    const sorted=values.sort((a,b)=>a-b);
    const at=(p:number)=>Number((sorted[Math.max(0,Math.ceil(sorted.length*p)-1)]??0).toFixed(2));
    return {samples:sorted.length,p95Ms:at(.95),p99Ms:at(.99),maxMs:at(1)};
  }
}
