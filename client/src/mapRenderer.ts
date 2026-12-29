import type { MapConfig, SnapshotRelic } from './protocol';
import {BushArt} from './bushArt';
import {IdleWarmup} from './idleWarmup';
import {MapTiles} from './mapTiles';
import {pointInView,type WorldViewport} from './worldViewport';

export class MapRenderer {
  private readonly tiles=new MapTiles();
  private requestedMap:MapConfig|null=null;
  private mapKey='';
  private readonly warmup=new IdleWarmup();
  private readonly bushArt=new BushArt();
  private snowflakes: { x: number; y: number; s: number; vx: number; vy: number; a: number }[] = [];

  constructor() {
    for (let i = 0; i < 120; i++) {
      this.snowflakes.push({
        x: Math.random() * 3400,
        y: Math.random() * 860,
        s: Math.random() < 0.7 ? 3 : 5,
        vx: -18 - Math.random() * 24,
        vy: 14 + Math.random() * 20,
        a: 0.25 + Math.random() * 0.45,
      });
    }
  }

  prepare(map:MapConfig):void{
    if(this.requestedMap===map)return;
    this.requestedMap=map;
    const key=JSON.stringify(map);if(key===this.mapKey)return;
    this.mapKey=key;
    for(const flake of this.snowflakes){flake.x=Math.random()*map.worldW;flake.y=Math.random()*map.worldH;}
    this.warmup.replace([...this.tiles.prepare(map),...this.bushArt.prepare(map)]);
  }
  dispose():void{this.warmup.replace([]);this.tiles.dispose();}
  terrainSprites(map:MapConfig,x:number,y:number,width:number,height:number){
    this.prepare(map);return this.tiles.visibleSprites(map,{x,y,width,height});
  }
  drawBackground(ctx:CanvasRenderingContext2D,map:MapConfig,x:number,y:number,width:number,height:number):void{
    this.prepare(map);this.tiles.draw(ctx,map,{x,y,width,height});
  }

  nativeBushes(map:MapConfig,x:number,y:number,time:number,view:WorldViewport){return this.bushArt.nativeSprites(map,x,y,time,view);}
  drawBushes(
    ctx: CanvasRenderingContext2D,
    map: MapConfig,
    localPlayerX: number,
    localPlayerY: number,
    time: number,
    view:WorldViewport,missingOnly=false
  ): void {
    this.bushArt.draw(ctx,map,localPlayerX,localPlayerY,time,view,missingOnly);
  }

  drawRelics(ctx: CanvasRenderingContext2D, relics: SnapshotRelic[], time: number,view:WorldViewport): void {
    for (const r of relics) {
      if(!pointInView(view,r.x,r.y,Math.max(r.healRadius,r.pickupRadius,60)+20))continue;
      if (r.healingActive) {
        const progress = 1 - r.healTimer / 2.5;
        ctx.save();
        ctx.fillStyle = 'rgba(52, 211, 153, 0.14)';
        ctx.beginPath();
        ctx.arc(r.x, r.y, r.healRadius, 0, Math.PI * 2);
        ctx.fill();

        ctx.strokeStyle = '#34d399';
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.arc(r.x, r.y, r.healRadius, 0, Math.PI * 2);
        ctx.stroke();

        ctx.fillStyle = 'rgba(110, 231, 183, 0.25)';
        ctx.beginPath();
        ctx.arc(r.x, r.y, r.healRadius * progress, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = '#f87171';
        ctx.font = 'bold 14px monospace';
        ctx.textAlign = 'center';
        ctx.fillText(`治疗 ${r.healTimer.toFixed(1)}s`, r.x, r.y - 12);
        ctx.restore();
        continue;
      }

      if (r.available) {
        ctx.save();ctx.strokeStyle='#7ce3ab';ctx.lineWidth=1.5;ctx.setLineDash([4,4]);ctx.beginPath();ctx.arc(r.x,r.y,r.pickupRadius,0,Math.PI*2);ctx.stroke();ctx.restore();
        const bob = Math.sin(time * 4) * 5;
        ctx.save();
        ctx.translate(r.x, r.y + bob);
        ctx.fillStyle = 'rgba(52, 211, 153, 0.35)';
        ctx.beginPath();
        ctx.arc(0, 0, 26, 0, Math.PI * 2);
        ctx.fill();
        // Pixel green cross
        ctx.fillStyle = '#064e3b';
        ctx.fillRect(-16, -16, 32, 32);
        ctx.fillStyle = '#10b981';
        ctx.fillRect(-12, -12, 24, 24);
        ctx.fillStyle = '#ecfdf5';
        ctx.fillRect(-4, -9, 8, 18);
        ctx.fillRect(-9, -4, 18, 8);
        ctx.restore();
      } else {
        ctx.save();
        ctx.fillStyle = 'rgba(148, 163, 184, 0.85)';
        ctx.font = 'bold 12px monospace';
        ctx.textAlign = 'center';
        ctx.fillStyle='#f87171';ctx.fillText(`符文 ${r.respawnIn}s`, r.x, r.y + 4);
        ctx.restore();
      }
    }
  }

  advanceSnow(dt:number,worldW:number,worldH:number):void{
    for(const f of this.snowflakes){
      f.x+=f.vx*dt;f.y+=f.vy*dt;
      if(f.x<0)f.x+=worldW;
      if(f.y>worldH)f.y-=worldH;
    }
  }
  visibleSnow(view:WorldViewport){return this.snowflakes.filter(f=>pointInView(view,f.x,f.y,f.s));}
  drawSnow(ctx:CanvasRenderingContext2D,view:WorldViewport):void{
    ctx.save();ctx.fillStyle='#e0f2fe';
    for (const f of this.snowflakes) {
      if(!pointInView(view,f.x,f.y,f.s))continue;
      ctx.globalAlpha = f.a;
      ctx.fillRect(Math.round(f.x), Math.round(f.y), f.s, f.s);
    }
    ctx.restore();
  }
}
