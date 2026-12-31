import type {SnapshotProjectile} from './protocol';
export type PlaybackProjectile=SnapshotProjectile & {visualHidden?:boolean};
type Sample={tick:number;p:SnapshotProjectile};
type Track={samples:Sample[];end?:number;done:boolean;shown:boolean;lastSeen:number};
const HISTORY=16;
/** Timeline aligned with delayed unit playback. Presentation never drives collision. */
export class ProjectilePlayback{
  private tracks=new Map<string,Track>();
  private latest=-1;
  reset(){this.tracks.clear();this.latest=-1;}
  observe(tick:number,active:SnapshotProjectile[],ends:SnapshotProjectile[]=[]){
    if(tick<this.latest)this.reset();this.latest=tick;
    const live=new Set(active.map(p=>p.id));
    for(const p of active)this.add(p,tick);
    for(const p of ends)if(p.endedAtTick!==undefined)this.add(p,p.endedAtTick,true);
    for(const [id,t] of this.tracks){
      if(tick-t.lastSeen>HISTORY){this.tracks.delete(id);continue;}
      if(!live.has(id)&&t.end===undefined){t.end=tick;const last=t.samples.at(-1)!;t.samples.push({tick,p:last.p});}
    }
  }
  observeEnds(ends:readonly SnapshotProjectile[]):void{
    for(const p of ends)if(p.endedAtTick!==undefined)this.add(p,p.endedAtTick,true);
  }
  private add(p:SnapshotProjectile,tick:number,ended=false){
    let t=this.tracks.get(p.id);
    if(!t){
      t={samples:[],done:false,shown:false,lastSeen:tick};this.tracks.set(p.id,t);
      const l=p.launch;if(l&&l.tick<tick&&tick-l.tick<=HISTORY)t.samples.push({tick:l.tick,p:{...p,x:l.x,y:l.y,endedAtTick:undefined}});
    }
    if(t.done||ended&&t.end===tick&&t.samples.at(-1)?.p.endedAtTick===tick)return;
    if(ended){t.end=tick;t.samples=t.samples.filter(s=>s.tick<=tick);}
    const last=t.samples.at(-1);if(last&&last.tick>tick)return;
    if(last?.tick===tick)t.samples.pop();
    t.samples.push({tick,p});t.lastSeen=Math.max(t.lastSeen,tick);
    while(t.samples.length>2&&t.samples[1].tick<this.latest-HISTORY)t.samples.shift();
  }
  sample(tick:number):PlaybackProjectile[]{
    const out:PlaybackProjectile[]=[];
    for(const t of this.tracks.values()){
      if(t.done||!t.samples.length||tick<t.samples[0].tick)continue;
      const end=t.end,last=t.samples.at(-1)!;
      if(end!==undefined&&tick>=end){
        // Show exact contact once, instead of disappearing before the endpoint.
        if(t.shown||tick-end<=1)out.push({...last.p,endedAtTick:end});t.done=true;continue;
      }
      const i=t.samples.findIndex(s=>s.tick>=tick);
      const b=i<0?last:t.samples[i],a=i<0?last:t.samples[Math.max(0,i-1)];
      const f=a.tick===b.tick?1:Math.max(0,Math.min(1,(tick-a.tick)/(b.tick-a.tick)));
      out.push({...b.p,endedAtTick:undefined,x:a.p.x+(b.p.x-a.p.x)*f,y:a.p.y+(b.p.y-a.p.y)*f});t.shown=true;
    }
    return out;
  }
  resume(){for(const [id,t] of this.tracks){if(t.end!==undefined)this.tracks.delete(id);else t.samples=[t.samples.at(-1)!];}}
}
