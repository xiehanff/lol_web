/** Bounded background preparation; a single texture job per idle slice.
 * The render loop never synchronously generates missing bush frames. */
export class IdleWarmup{
  private jobs:(()=>void)[]=[];
  private scheduled=false;
  replace(jobs:(()=>void)[]):void{this.jobs=jobs;this.schedule();}
  enqueue(job:()=>void,priority=false):void{if(priority)this.jobs.unshift(job);else this.jobs.push(job);this.schedule();}
  private schedule():void{
    if(this.scheduled||!this.jobs.length)return;
    this.scheduled=true;
    const run=()=>{this.scheduled=false;const job=this.jobs.shift();try{job?.();}finally{this.schedule();}};
    if(typeof requestIdleCallback==='function')requestIdleCallback(run,{timeout:150});
    else setTimeout(run,16);
  }
}
