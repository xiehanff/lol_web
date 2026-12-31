/** Bounded background preparation; one texture job per idle slice by default.
 * The render loop never synchronously generates missing bush frames. */
export class IdleWarmup{
  private jobs:(()=>void)[]=[];
  private scheduled=false;
  constructor(private maxPerSlice=1,private timeoutMs=150){}
  replace(jobs:(()=>void)[]):void{this.jobs=jobs;this.schedule();}
  enqueue(job:()=>void,priority=false):void{if(priority)this.jobs.unshift(job);else this.jobs.push(job);this.schedule();}
  /** Only call while blocking on preparation, never on a battle frame. */
  drain():void{while(this.jobs.length)this.jobs.shift()!();}
  private schedule():void{
    if(this.scheduled||!this.jobs.length)return;
    this.scheduled=true;
    const run=()=>{this.scheduled=false;try{for(let i=0;i<this.maxPerSlice&&this.jobs.length;i++)this.jobs.shift()!();}finally{this.schedule();}};
    if(typeof requestIdleCallback==='function')requestIdleCallback(run,{timeout:this.timeoutMs});
    else setTimeout(run,16);
  }
}
