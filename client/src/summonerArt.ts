import type {SnapshotPlayer,SnapshotProjectile} from './protocol';
import type {InterpPos} from './renderer';

/** Explicit summoner effects only; no new client timers or inferred state. */
export function drawSummonerAuras(ctx:CanvasRenderingContext2D,p:SnapshotPlayer,ip:InterpPos,clock:number){
  const spells=Object.values(p.summonerSpells??{});
  const active=(id:string)=>spells.some(s=>s.id===id&&s.active);
  const exhaust=p.statuses?.some(s=>s.kind==='exhaust');
  const {x,y,z}=ip,r=p.radius;
  ctx.save();
  if(active('ghost')){
    ctx.save();ctx.translate(x,y-8-z);ctx.rotate(p.facing);
    ctx.fillStyle='rgba(133,233,242,.45)';
    for(let i=0;i<4;i++){const gap=(clock*35+i*12)%48;ctx.fillRect(-r-gap,-12+i*7,18,3);}
    ctx.restore();
    ctx.strokeStyle='#a5e9f4';ctx.lineWidth=2;ctx.setLineDash([7,6]);ctx.lineDashOffset=-clock*30;
    ctx.beginPath();ctx.ellipse(x,y+2,r+12,13,0,0,Math.PI*2);ctx.stroke();ctx.setLineDash([]);
  }
  if(active('barrier')&&p.shield>0){
    ctx.strokeStyle='#ffde86';ctx.fillStyle='rgba(255,204,81,.075)';ctx.lineWidth=2.5;
    ctx.beginPath();ctx.ellipse(x,y-27-z,36,44,0,0,Math.PI*2);ctx.fill();ctx.stroke();
    ctx.strokeStyle='#fff1bb';ctx.lineWidth=1.5;
    for(let i=0;i<4;i++){const a=clock*.7+i*Math.PI/2;ctx.beginPath();ctx.ellipse(x,y-27-z,31,39,0,a,a+.42);ctx.stroke();}
  }
  if(exhaust){
    ctx.strokeStyle='#9d8bc9';ctx.lineWidth=3;
    ctx.beginPath();ctx.ellipse(x,y+4,r+8,13,0,0,Math.PI*2);ctx.stroke();
    ctx.fillStyle='#dac5fa';
    for(let i=0;i<3;i++){
      const a=clock*.6+i*Math.PI*2/3,px=x+Math.cos(a)*(r+7),py=y+Math.sin(a)*10;
      ctx.beginPath();ctx.moveTo(px-4,py-8);ctx.lineTo(px+4,py-8);ctx.lineTo(px,py-2);ctx.closePath();ctx.fill();
    }
  }
  ctx.restore();
}

export function drawSummonerProjectile(ctx:CanvasRenderingContext2D,p:SnapshotProjectile):boolean{
  if(p.visual!=='summoner_snowball')return false;
  const r=Math.max(.5,p.radius);
  ctx.save();ctx.fillStyle='rgba(153,220,247,.48)';ctx.fillRect(-r*3,-r*.36,r*2.4,r*.72);
  ctx.fillStyle='#bfe9f8';ctx.beginPath();ctx.arc(0,0,r,0,Math.PI*2);ctx.fill();
  ctx.fillStyle='#f5fcff';ctx.beginPath();ctx.arc(r*.12,-r*.1,r*.76,0,Math.PI*2);ctx.fill();
  ctx.fillStyle='#c6e8f8';ctx.fillRect(-r*.48,r*.18,r*.42,r*.35);
  ctx.strokeStyle='#86d3f2';ctx.lineWidth=1.5;ctx.beginPath();ctx.arc(0,0,Math.max(0,r-.6),.13,Math.PI*1.3);ctx.stroke();
  ctx.fillStyle='#e8faff';for(let i=0;i<3;i++)ctx.fillRect(-r*(1.5+i*.8),r*(i%2-.5),r*.3,r*.3);
  ctx.restore();return true;
}

export function drawSnowballMark(ctx:CanvasRenderingContext2D,x:number,y:number,r:number){
  ctx.save();ctx.translate(x,y);
  ctx.strokeStyle='#d7f6ff';ctx.lineWidth=2;ctx.setLineDash([5,4]);
  ctx.beginPath();ctx.ellipse(0,2,r+9,Math.max(8,r*.45),0,0,Math.PI*2);ctx.stroke();ctx.setLineDash([]);
  ctx.restore();
}

export function drawSnowballMarkBadge(ctx:CanvasRenderingContext2D,x:number,y:number){
  ctx.save();ctx.translate(x,y);
  ctx.fillStyle='#143b53';ctx.beginPath();ctx.arc(0,0,11,0,Math.PI*2);ctx.fill();
  ctx.strokeStyle='#caf3ff';ctx.lineWidth=2;ctx.beginPath();ctx.arc(0,0,10,0,Math.PI*2);ctx.stroke();
  ctx.strokeStyle='#f4feff';ctx.lineWidth=1.8;
  for(let i=0;i<3;i++){
    const a=i*Math.PI/3,u=Math.cos(a),v=Math.sin(a);
    ctx.beginPath();ctx.moveTo(-u*7,-v*7);ctx.lineTo(u*7,v*7);ctx.stroke();
    for(const sign of [-1,1]){
      ctx.beginPath();ctx.moveTo(sign*u*6,sign*v*6);ctx.lineTo(sign*u*3+v*2,sign*v*3-u*2);
      ctx.moveTo(sign*u*6,sign*v*6);ctx.lineTo(sign*u*3-v*2,sign*v*3+u*2);ctx.stroke();
    }
  }
  ctx.restore();
}
