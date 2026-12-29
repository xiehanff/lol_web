import type { MapConfig, SnapshotRelic } from './protocol';
import {BushArt} from './bushArt';
import {IdleWarmup} from './idleWarmup';
import {drawBridgeFloorDetails} from './bridgeFloorArt';
import {drawAbyss,drawBridgeDeck,drawBridgeElevation} from './bridgeDepthArt';

export class MapRenderer {
  private bgCanvas: HTMLCanvasElement | null = null;
  private requestedMap:MapConfig|null=null;
  private mapKey='';
  private placeholder:HTMLCanvasElement|null=null;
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

  prepare(map:MapConfig,onReady?:(canvas:HTMLCanvasElement)=>void):void{
    if(this.requestedMap===map)return;
    this.requestedMap=map;
    // Lobby and battle welcome deserialize equivalent static map objects.
    const key=JSON.stringify(map);if(key===this.mapKey)return;
    this.mapKey=key;this.bgCanvas=null;this.placeholder=null;
    for(const flake of this.snowflakes){flake.x=Math.random()*map.worldW;flake.y=Math.random()*map.worldH;}
    this.warmup.replace([()=>{const canvas=this.buildBackground(map);this.bgCanvas=canvas;onReady?.(canvas);},...this.bushArt.prepare(map)]);
  }
  dispose():void{this.warmup.replace([]);}
  getBackground(map:MapConfig):HTMLCanvasElement{
    this.prepare(map);
    if(this.bgCanvas)return this.bgCanvas;
    if(!this.placeholder){const c=document.createElement('canvas');c.width=64;c.height=32;const ctx=c.getContext('2d')!;
      ctx.fillStyle='#101d31';ctx.fillRect(0,0,64,32);ctx.fillStyle='#405463';ctx.fillRect(map.bridgeLeft/map.worldW*64,map.bridgeTop/map.worldH*32,(map.bridgeRight-map.bridgeLeft)/map.worldW*64,(map.bridgeBottom-map.bridgeTop)/map.worldH*32);this.placeholder=c;}
    return this.placeholder;
  }
  private buildBackground(map: MapConfig): HTMLCanvasElement {
    // Render at 1/2 resolution then scale 2x with imageSmoothingEnabled=false for crisp pixel art!
    const scale = 2;
    const w = Math.floor(map.worldW / scale);
    const h = Math.floor(map.worldH / scale);
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    const ctx = c.getContext('2d')!;
    ctx.imageSmoothingEnabled = false;

    const top = Math.floor(map.bridgeTop / scale);
    const bot = Math.floor(map.bridgeBottom / scale);

    const left = map.bridgeLeft / scale, right = map.bridgeRight / scale;
    const midY = (top + bot) / 2, midX = w / 2;
    const rect = (x:number,y:number,ww:number,hh:number,color:string) => {
      ctx.fillStyle=color;ctx.fillRect(Math.round(x),Math.round(y),Math.round(ww),Math.round(hh));
    };
    const bounds={left,right,top,bottom:bot,worldW:w,worldH:h};
    drawAbyss(rect,bounds);
    // Perspective flagstones and a raised side silhouette separate the actual
    // walkable deck from the inaccessible face and ravine.
    ctx.save();ctx.beginPath();ctx.rect(left,top,right-left,bot-top);ctx.clip();
    drawBridgeDeck(ctx,rect,bounds);
    drawBridgeFloorDetails(rect,{left,right,top,bottom:bot,tileW:62,tileH:35});
    // Broken frost fractures and carved road markers.
    for(let x=left+25;x<right;x+=95){
      rect(x,midY-3,12,2,'#657c86');rect(x+5,midY-7,2,11,'#657c86');
      rect(x+3,midY-2,5,2,'#9caaac');
    }
    const diamond=(x:number,y:number,r:number,col:string)=>{
      for(let dy=-r;dy<=r;dy++){const half=r-Math.abs(dy);rect(x-half,y+dy,half*2+1,1,col);}
    };
    diamond(midX,midY,48,'#2d4357');diamond(midX,midY,43,'#627b8a');diamond(midX,midY,39,'#354f61');
    diamond(midX,midY,24,'#526c78');diamond(midX,midY,19,'#283d50');
    rect(midX-2,midY-26,4,52,'#99b7bd');rect(midX-26,midY-2,52,4,'#99b7bd');
    diamond(midX,midY,7,'#d6e3e2');
    for(const st of map.structures){
      const x=st.x/scale,y=st.y/scale,r=st.radius/scale+9;
      diamond(x,y,r+2,'#263849');diamond(x,y,r,'#5a7280');diamond(x,y,r-3,'#3b5160');
      const team=st.team==='blue'?'#759fbe':'#a07882';
      for(let j=0;j<4;j++){const a=j*Math.PI/2;diamond(x+Math.cos(a)*r*.72,y+Math.sin(a)*r*.72,3,team);}
    }
    // Fountain platforms use the actual rectangular healing region; ornament is purely decorative.
    for(const [f,blue] of [[map.blueFountain,true],[map.redFountain,false]] as const){
      const x=f.x1/scale,y=f.y1/scale,ww=(f.x2-f.x1)/scale,hh=(f.y2-f.y1)/scale;
      rect(x,y,ww,hh,blue?'#294e62':'#624650');
      rect(x+2,y+2,ww-4,hh-4,blue?'#3a6273':'#72535d');
      rect(x+5,y+5,ww-10,hh-10,'#344e60');
      const cx=x+ww/2,cy=y+hh/2;
      diamond(cx,cy,Math.min(ww,hh)*.40,blue?'#487e95':'#935e68');
      diamond(cx,cy,Math.min(ww,hh)*.34,'#293d50');
      for(let i=0;i<8;i++){const a=i*Math.PI/4;diamond(cx+Math.cos(a)*32,cy+Math.sin(a)*32,4,blue?'#a0deee':'#eab0ac');}
      diamond(cx,cy,12,blue?'#66c6e0':'#e09b9a');diamond(cx,cy,6,'#e0f1f0');
      rect(x,y,ww,1,blue?'#8db8ce':'#c8969c');rect(x,y+hh-1,ww,1,blue?'#8db8ce':'#c8969c');
    }
    for(const r of map.relics){const x=r.x/scale,y=r.y/scale;diamond(x,y,18,'#24394a');diamond(x,y,15,'#6f8e94');diamond(x,y,12,'#345663');diamond(x,y,5,'#72b7b3');}
    ctx.restore();
    drawBridgeElevation(rect,bounds);

    return c;
  }

  drawBushes(
    ctx: CanvasRenderingContext2D,
    map: MapConfig,
    localPlayerX: number,
    localPlayerY: number,
    time: number
  ): void {
    this.bushArt.draw(ctx,map,localPlayerX,localPlayerY,time);
  }

  drawRelics(ctx: CanvasRenderingContext2D, relics: SnapshotRelic[], time: number): void {
    for (const r of relics) {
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

        ctx.fillStyle = '#ecfdf5';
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
        ctx.fillStyle='#b9cdd6';ctx.fillText(`符文 ${r.respawnIn}s`, r.x, r.y + 4);
        ctx.restore();
      }
    }
  }

  updateAndDrawSnow(ctx: CanvasRenderingContext2D, dt: number, worldW: number, worldH: number): void {
    ctx.save();
    ctx.fillStyle = '#e0f2fe';
    for (const f of this.snowflakes) {
      f.x += f.vx * dt;
      f.y += f.vy * dt;
      if (f.x < 0) f.x += worldW;
      if (f.y > worldH) f.y -= worldH;
      ctx.globalAlpha = f.a;
      ctx.fillRect(Math.round(f.x), Math.round(f.y), f.s, f.s);
    }
    ctx.restore();
  }
}
