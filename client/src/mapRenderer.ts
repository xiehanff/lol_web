import type { MapConfig, SnapshotRelic } from './protocol';

export class MapRenderer {
  private bgCanvas: HTMLCanvasElement | null = null;
  private builtMap:MapConfig|null=null;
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

  getBackground(map: MapConfig): HTMLCanvasElement {
    if (this.bgCanvas && this.builtMap===map) return this.bgCanvas;
    this.builtMap=map;
    for(const flake of this.snowflakes){flake.x=Math.random()*map.worldW;flake.y=Math.random()*map.worldH;}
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
    // Deterministic rock, ice and snow preserve the same map across clients.
    let seed=75281;
    const rand=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};
    const pick=(colors:string[])=>colors[Math.floor(rand()*colors.length)];
    rect(0,0,w,h,'#101d31');
    for(let y=0;y<h;y+=5){
      const depth=Math.max(0,1-Math.abs(y-midY)/(h*.58));
      rect(0,y,w,5,`rgb(${Math.round(10+depth*10)},${Math.round(20+depth*18)},${Math.round(34+depth*27)})`);
    }
    // Cliff silhouettes and icicle terraces outside the playable wall.
    for(let i=0;i<160;i++){
      const x=rand()*w, y=i%2?bot+18+rand()*(h-bot):rand()*Math.max(2,top-16);
      const width=10+rand()*45, height=7+rand()*26;
      rect(x,y,width,height,pick(['#14283e','#1a3048','#203b54','#11253b']));
      rect(x+2,y,width*.65,2,'#294a62');
      if(i%5===0)rect(x+width*.25,y+2,3,height+5,'#42647a');
    }
    // Bridge body and shadow ledge.
    rect(left-7,top-13,right-left+14,bot-top+33,'#0b1727');
    rect(left-3,bot,right-left+6,20,'#26394d');
    for(let x=left;x<right;x+=48){
      rect(x,bot+5,24,14,'#1a2a3e');rect(x+2,bot+5,21,3,'#43576b');
      rect(x+27,bot+4,18,18,'#122236');
    }
    // A muted, deliberately low-contrast lane makes silhouettes and hit VFX easy to read.
    ctx.save();ctx.beginPath();ctx.rect(left,top,right-left,bot-top);ctx.clip();
    rect(left,top,right-left,bot-top,'#263a4d');
    const stones=['#405463','#40515f','#455967','#3a5060','#435764','#3e525f','#495b67'];
    const tileW=28,tileH=22;
    for(let row=0,ty=top;ty<bot;ty+=tileH,row++){
      const shift=row%2?tileW/2:0;
      for(let tx=left-tileW;tx<right;tx+=tileW){
        const x=tx+shift,nearEdge=Math.min(ty-top,bot-ty)<26;
        rect(x+1,ty+1,tileW-2,tileH-2,pick(stones));
        rect(x+2,ty+1,tileW-4,1,'#536a76');
        rect(x+2,ty+tileH-2,tileW-4,1,'#314655');
        const n=rand();
        if(n<.09){rect(x+4,ty+5,6,1,'#2c4254');rect(x+9,ty+5,1,5,'#2c4254');rect(x+9,ty+9,5,1,'#2c4254');}
        if(n>.89||nearEdge&&n>.60){
          rect(x+3,ty+2,8+rand()*6,3,'#708b99');rect(x+4,ty+2,6,1,'#afc4ca');
        }
        if(n>.5&&n<.66)rect(x+5,ty+8,3,2,'#526976');
      }
    }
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
    // Parapets mark the exact server x/y bounds, with stepped masonry and icy snow caps.
    for(const isTop of [true,false]){
      const y=isTop?top:bot;
      rect(left,isTop?y-19:y,right-left,18,'#1a2e43');
      rect(left,isTop?y-17:y+2,right-left,12,'#526f83');
      for(let x=left;x<right;x+=31){
        const blockW=Math.min(28,right-x);if(blockW<=0)continue;
        rect(x+1,isTop?y-19:y+1,blockW,8,'#658698');
        rect(x+2,isTop?y-19:y+1,blockW-2,3,'#c0dbe0');
        rect(x+4,isTop?y-14:y+6,blockW-7,4,'#86a5b5');
        if(Math.floor(x/31)%7===0){
          rect(x+5,isTop?y-25:y+12,17,9,'#334e66');rect(x+7,isTop?y-25:y+12,13,3,'#b5dce2');
          rect(x+12,isTop?y-27:y+17,4,6,'#77c9e3');
        }
      }
      rect(left,y-(isTop?1:0),right-left,1,'#bdd2d9');
    }
    for(const x of [left-7,right]){
      rect(x,top,7,bot-top,'#263e54');rect(x+1,top,2,bot-top,'#a0bcc8');
    }

    this.bgCanvas = c;
    return c;
  }

  drawBushes(
    ctx: CanvasRenderingContext2D,
    map: MapConfig,
    localPlayerX: number,
    localPlayerY: number,
    time: number
  ): void {
    for (const b of map.bushes) {
      const inside =
        localPlayerX >= b.x &&
        localPlayerX <= b.x + b.w &&
        localPlayerY >= b.y &&
        localPlayerY <= b.y + b.h;
      ctx.save();
      ctx.globalAlpha = inside ? 0.42 : 0.92;

      ctx.fillStyle = '#2a5557';
      ctx.fillRect(b.x,b.y,b.w,b.h);
      ctx.beginPath();ctx.rect(b.x,b.y,b.w,b.h);ctx.clip();
      for(let gy=b.y+7;gy<b.y+b.h;gy+=17){
        for(let gx=b.x+7;gx<b.x+b.w;gx+=15){
          const hash=Math.abs(Math.sin(gx*12.9898+gy*78.23)*43758.54)%1;
          const sway=Math.round(Math.sin(time*2+gx*.045)*2);
          const x=gx+sway,y=gy+Math.round(hash*8),height=11+Math.round(hash*10);
          ctx.fillStyle='#193d43';ctx.fillRect(x-5,y-3,13,height);
          ctx.fillStyle=hash>.5?'#487e78':'#356b68';ctx.fillRect(x-3,y-3,9,height-4);
          ctx.fillStyle='#78aaa0';ctx.fillRect(x,y-6,3,height-8);
          if(hash>.76){ctx.fillStyle='#c4d9d3';ctx.fillRect(x-3,y-4,7,2);}
        }
      }
      ctx.strokeStyle='rgba(130,198,177,.65)';ctx.lineWidth=2;ctx.strokeRect(b.x,b.y,b.w,b.h);
      ctx.restore();
    }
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
