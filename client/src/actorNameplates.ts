import type {SnapshotPlayer} from './protocol';
import {IdleWarmup} from './idleWarmup';
const FONT='bold 12px "PingFang SC", "Microsoft YaHei", monospace';
const HEIGHT=20;
const colorOf=(p:SnapshotPlayer)=>p.team==='blue'?'#38bdf8':'#ef4444';
const labelOf=(p:SnapshotPlayer)=>`${p.username} · ${p.championName}`;
export const nameplateKey=(p:SnapshotPlayer,density:number)=>`${density}:${p.team}:${labelOf(p)}`;
function badge(ctx:CanvasRenderingContext2D,label:string,teamColor:string,x:number,y:number,w:number):void{
  ctx.fillStyle='rgba(9, 13, 24, 0.86)';ctx.fillRect(x,y,w,18);
  ctx.strokeStyle=teamColor;ctx.lineWidth=1.5;ctx.strokeRect(x,y,w,18);
  ctx.fillStyle=teamColor;ctx.fillRect(x+4,y+4,10,10);
  ctx.font=FONT;ctx.fillStyle='#f8fafc';ctx.textAlign='left';ctx.textBaseline='middle';ctx.fillText(label,x+18,y+9.5);
}
type Cached={canvas:HTMLCanvasElement;width:number};
/** Names and team colors do not change at 60Hz. Prepare one high-DPI raster per
 * visible identity in idle time; leave dynamic health and status bars live. */
export class ActorNameplates {
  private readonly cache=new Map<string,Cached>();
  private readonly warmup=new IdleWarmup();
  private signature='';
  prepare(players:readonly SnapshotPlayer[],density:number):void{
    const unique=new Map(players.map(p=>[nameplateKey(p,density),p]));
    const keys=[...unique.keys()].sort(),signature=JSON.stringify(keys);
    if(signature===this.signature)return;this.signature=signature;
    const wanted=new Set(keys);for(const key of this.cache.keys())if(!wanted.has(key))this.cache.delete(key);
    this.warmup.replace(keys.flatMap(key=>{
      if(this.cache.has(key))return[];const p=unique.get(key)!,label=labelOf(p),color=colorOf(p);
      return[()=>{const c=document.createElement('canvas'),ctx=c.getContext('2d')!;ctx.font=FONT;
        const w=Math.ceil(ctx.measureText(label).width+22);c.width=Math.ceil((w+2)*density);c.height=Math.ceil(HEIGHT*density);
        ctx.setTransform(density,0,0,density,0,0);badge(ctx,label,color,1,1,w);this.cache.set(key,{canvas:c,width:w+2});}];
    }));
  }
  cachedBadge(p:SnapshotPlayer,density:number):Cached|undefined{return this.cache.get(nameplateKey(p,density));}
  draw(ctx:CanvasRenderingContext2D,p:SnapshotPlayer,density:number,centerX:number,y:number):void{
    const cached=this.cache.get(nameplateKey(p,density));
    if(cached){ctx.imageSmoothingEnabled=true;ctx.drawImage(cached.canvas,centerX-cached.width/2,y-1,cached.width,HEIGHT);return;}
    const label=labelOf(p);ctx.font=FONT;const w=Math.ceil(ctx.measureText(label).width+22);badge(ctx,label,colorOf(p),centerX-w/2,y,w);
  }
  clear():void{this.signature='';this.warmup.replace([]);this.cache.clear();}
}

/** Body-relative clearance shared by Canvas and WebGL nameplates. */
export function championNameplateHeight(p:Pick<SnapshotPlayer,'championId'|'skills'>):number{
  return p.championId==='swain'&&p.skills.R.active?125:p.championId==='masteryi'&&p.skills.W.active?112:p.championId==='malphite'?100:91;
}
