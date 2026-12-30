import type {Position} from './positionInterpolator';
type Timing={samples:number[];max:number};
const timing=():Timing=>({samples:[],max:0});
const rounded=(n:number)=>Number(Math.min(600000,Math.max(0,n)).toFixed(2));
function add(metric:Timing,value:number):void{
  if(!Number.isFinite(value)||value<0)return;
  metric.max=Math.max(metric.max,value);
  if(metric.samples.length<2000)metric.samples.push(value);
}
function percentile(metric:Timing,q:number):number{
  const sorted=metric.samples.sort((a,b)=>a-b);
  return rounded(sorted[Math.max(0,Math.ceil(sorted.length*q)-1)]??0);
}
/** Per-window in-memory telemetry; never logs input content or identifiers. */
export class ClientPerformance {
  private startAt=0;
  private lastFrame?:number;
  private lastSnapshot?:number;
  private frame=timing();private render=timing();
  private frameMaxAtMs=0;
  private frames=0;private hiddenFrames=0;private longFrames=0;private renderOverBudgetFrames=0;
  private snapshotCount=0;private snapshotGapMax=0;private snapshotWorkMax=0;
  private pingMax=0;private ackMax=0;private ackCount=0;private lastTick=0;
  private sent=new Map<number,number>();
  private active=false;
  private focusChanges=0;private visibilityChanges=0;
  private hidden=false;
  private hiddenSince?:number;
  private resumeSince?:number;
  private backgroundResumes=0;private backgroundResumeMaxMs=0;
  private previousWalk?:Position;
  private walkFrames=0;private walkStalls=0;private walkReversals=0;private walkErrorMax=0;private bridgedFrames=0;
  start(now=performance.now(),hidden=false):void{
    this.active=true;this.previousWalk=undefined;this.startAt=now;this.lastFrame=this.lastSnapshot=undefined;this.lastTick=0;this.sent.clear();this.hidden=hidden;this.hiddenSince=hidden?now:undefined;this.resumeSince=undefined;this.clearWindow();
  }
  stop():void{this.active=false;this.previousWalk=undefined;this.sent.clear();this.lastFrame=this.lastSnapshot=undefined;}
  private clearWindow():void{
    this.frame=timing();this.render=timing();this.frames=this.hiddenFrames=this.longFrames=this.frameMaxAtMs=this.renderOverBudgetFrames=0;
    this.snapshotCount=this.snapshotGapMax=this.snapshotWorkMax=this.pingMax=this.ackMax=this.ackCount=0;
    this.focusChanges=this.visibilityChanges=this.backgroundResumes=this.backgroundResumeMaxMs=0;
    this.walkFrames=this.walkStalls=this.walkReversals=this.walkErrorMax=this.bridgedFrames=0;
  }
  observeFrame(now:number,cost:number,hidden:boolean):void{
    if(!this.active)return;
    if(hidden!==this.hidden)this.observeVisibility(hidden,now);
    this.frames++;
    if(hidden){this.hiddenFrames++;return;}
    if(this.resumeSince!==undefined){
      this.backgroundResumes++;this.backgroundResumeMaxMs=Math.max(this.backgroundResumeMaxMs,now-this.resumeSince);
      this.resumeSince=undefined;
    }
    if(this.lastFrame!==undefined){
      const interval=now-this.lastFrame;if(interval>this.frame.max)this.frameMaxAtMs=Date.now();add(this.frame,interval);if(interval>=50)this.longFrames++;
    }
    this.lastFrame=now;add(this.render,cost);if(Number.isFinite(cost)&&cost>=16)this.renderOverBudgetFrames++;
  }
  observeMovement(hidden:boolean,expected:boolean,shown:Position|undefined,authority:Position|undefined,facing:number,bridging:boolean):void{
    if(!this.active||hidden){this.previousWalk=undefined;return;}
    if(bridging)this.bridgedFrames++;
    if(!expected||!shown||!authority){this.previousWalk=undefined;return;}
    if(this.previousWalk){
      const dx=shown.x-this.previousWalk.x,dy=shown.y-this.previousWalk.y;
      this.walkFrames++;
      if(Math.hypot(dx,dy)<.025)this.walkStalls++;
      else if(dx*Math.cos(facing)+dy*Math.sin(facing)<-.025)this.walkReversals++;
      this.walkErrorMax=Math.max(this.walkErrorMax,Math.hypot(shown.x-authority.x,shown.y-authority.y));
    }
    this.previousWalk={...shown};
  }
  observeFocus():void{if(this.active)this.focusChanges++;}
  observeVisibility(hidden:boolean,now=performance.now()):void{
    if(!this.active||hidden===this.hidden)return;
    this.hidden=hidden;this.visibilityChanges++;
    // Browser throttling or suspended callbacks are not foreground stalls.
    this.lastFrame=this.lastSnapshot=undefined;this.previousWalk=undefined;this.sent.clear();
    if(hidden){this.hiddenSince=this.resumeSince??now;this.resumeSince=undefined;}
    else{this.resumeSince=this.hiddenSince??now;this.hiddenSince=undefined;}
  }
  observePing(ms:number):void{if(this.active&&!this.hidden&&Number.isFinite(ms))this.pingMax=Math.max(this.pingMax,ms);}
  observeInput(seq:number,now:number):void{
    if(!this.active||this.hidden)return;
    if(this.sent.size>=128)this.sent.delete(this.sent.keys().next().value!);
    this.sent.set(seq,now);
  }
  observeSnapshot(now:number,tick:number,ack:number|undefined,workMs:number):void{
    if(!this.active||this.hidden)return;
    if(this.lastSnapshot!==undefined)this.snapshotGapMax=Math.max(this.snapshotGapMax,now-this.lastSnapshot);
    this.lastSnapshot=now;this.lastTick=tick;this.snapshotCount++;
    this.snapshotWorkMax=Math.max(this.snapshotWorkMax,workMs);
    if(ack!==undefined)for(const [seq,at] of this.sent){
      if(seq>ack)break;
      this.ackMax=Math.max(this.ackMax,now-at);this.ackCount++;this.sent.delete(seq);
    }
  }
  take(now:number,hidden:boolean,focused:boolean,wallClock=Date.now()){
    if(!this.active||now-this.startAt<5000)return null;
    const report={type:'client_perf' as const,windowMs:rounded(now-this.startAt),frames:this.frames,hiddenFrames:this.hiddenFrames,
      frameP95Ms:percentile(this.frame,.95),frameMaxMs:rounded(this.frame.max),frameMaxAtMs:this.frameMaxAtMs,renderP95Ms:percentile(this.render,.95),renderP99Ms:percentile(this.render,.99),renderMaxMs:rounded(this.render.max),renderOverBudgetFrames:this.renderOverBudgetFrames,
      longFrames:this.longFrames,backgroundResumes:this.backgroundResumes,backgroundResumeMaxMs:rounded(this.backgroundResumeMaxMs),focusChanges:this.focusChanges,visibilityChanges:this.visibilityChanges,snapshotCount:this.snapshotCount,snapshotGapMaxMs:rounded(this.snapshotGapMax),snapshotWorkMaxMs:rounded(this.snapshotWorkMax),
      walkFrames:this.walkFrames,walkStallFrames:this.walkStalls,walkReverseFrames:this.walkReversals,walkAuthorityErrorMax:rounded(this.walkErrorMax),remoteWalkBridgeFrames:this.bridgedFrames,
      pingMaxMs:rounded(this.pingMax),ackMaxMs:rounded(this.ackMax),ackCount:this.ackCount,lastTick:this.lastTick,hidden,focused,clientTimeMs:wallClock};
    this.startAt=now;this.clearWindow();return report;
  }
}
