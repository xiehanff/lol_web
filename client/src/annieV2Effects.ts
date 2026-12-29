import type {SnapshotProjectile,SnapshotMinion,SnapshotPlayer} from './protocol';
import type {ActiveVfx,InterpPos} from './renderer';
const FIRE='#ff7a32',EMBER='#ffc266',HOT='#fff2bc',tau=Math.PI*2;
const clamp=(t:number)=>Math.max(0,Math.min(1,t));
function circle(ctx:CanvasRenderingContext2D,r:number){ctx.beginPath();ctx.arc(0,0,r,0,tau);}
function spark(ctx:CanvasRenderingContext2D,x:number,y:number,r:number){ctx.fillRect(Math.round(x-r/2),Math.round(y-r),r,r*2);ctx.fillRect(Math.round(x-r),Math.round(y-r/2),r*2,r);}
function flameParticles(ctx:CanvasRenderingContext2D,r:number,t:number,n:number,half=Math.PI){
  for(let i=0;i<n;i++){const a=-half+2*half*(i+.45)/n,dist=r*(.18+.68*t)*(.76+(i%3)*.12);
    ctx.fillStyle=i%3?EMBER:HOT;spark(ctx,Math.cos(a)*dist,Math.sin(a)*dist,Math.max(2,5*(1-t)));
  }
}
export function drawAnnieV2Projectile(ctx:CanvasRenderingContext2D,p:SnapshotProjectile,clock:number):boolean{
  if(p.visual!=='annie_q')return false;const r=p.radius;if(!(r>0))return true;
  ctx.save();ctx.globalAlpha=.35;ctx.fillStyle=FIRE;circle(ctx,r);ctx.fill();ctx.clip();
  ctx.globalAlpha=1;
  const g=ctx.createRadialGradient(r*.25,0,0,0,0,r);g.addColorStop(0,HOT);g.addColorStop(.35,EMBER);g.addColorStop(1,'rgba(180,40,10,0)');
  ctx.fillStyle=g;circle(ctx,r);ctx.fill();
  ctx.strokeStyle=EMBER;ctx.lineWidth=2.2;ctx.beginPath();ctx.arc(0,0,r*.78,clock*9,clock*9+Math.PI*1.2);ctx.stroke();
  ctx.fillStyle=HOT;spark(ctx,r*.25,0,r*.22);ctx.restore();return true;
}
export function drawAnnieV2Burst(ctx:CanvasRenderingContext2D,v:ActiveVfx,progress:number):boolean{
  if(v.visual!=='annie_q'&&v.visual!=='annie_w'&&v.visual!=='annie_r')return false;
  const r=v.radius,t=clamp(progress),fade=1-t;if(!(r>0))return true;
  ctx.save();ctx.translate(v.x,v.y);ctx.globalAlpha=fade;
  if(v.visual==='annie_w'){
    const half=v.halfAngle??0;if(!(half>0)){ctx.restore();return true;}
    ctx.rotate(v.angle??0);ctx.beginPath();ctx.moveTo(0,0);ctx.arc(0,0,r,-half,half);ctx.closePath();ctx.fillStyle='rgba(255,105,28,.22)';ctx.fill();ctx.strokeStyle=EMBER;ctx.lineWidth=1.7;ctx.stroke();ctx.clip();
    for(let i=0;i<3;i++){const front=r*clamp(.18+t*1.12-i*.16);if(front<=0)continue;
      ctx.strokeStyle=[HOT,EMBER,FIRE][i];ctx.lineWidth=[3,8,15][i];ctx.beginPath();ctx.arc(0,0,front,-half,half);ctx.stroke();
    }
    flameParticles(ctx,r,t,13,half*.94);
  }else{
    circle(ctx,r);ctx.fillStyle=v.visual==='annie_r'?'rgba(255,95,25,.28)':'rgba(255,180,70,.17)';ctx.fill();ctx.strokeStyle=EMBER;ctx.lineWidth=2;ctx.stroke();ctx.clip();
    const rr=r*(.22+.75*t);ctx.strokeStyle=FIRE;ctx.lineWidth=v.visual==='annie_r'?9:4;circle(ctx,rr);ctx.stroke();ctx.strokeStyle=HOT;ctx.lineWidth=2;circle(ctx,rr);ctx.stroke();
    flameParticles(ctx,r,t,v.visual==='annie_r'?16:8);
  }
  ctx.restore();return true;
}
export function drawAnnieReadyAura(ctx:CanvasRenderingContext2D,p:SnapshotPlayer,ip:InterpPos,clock:number){
  if(p.championId!=='annie'||!p.alive||!p.skills.passiveActive)return;
  const r=p.radius+7;ctx.save();ctx.translate(ip.x,ip.y+2-ip.z);
  ctx.globalAlpha=.72;ctx.strokeStyle=EMBER;ctx.lineWidth=2;ctx.setLineDash([6,4]);ctx.beginPath();ctx.ellipse(0,0,r,r*.43,0,0,tau);ctx.stroke();ctx.setLineDash([]);
  for(let i=0;i<4;i++){const a=clock*2+i*tau/4;ctx.fillStyle=i%2?HOT:EMBER;spark(ctx,Math.cos(a)*r,Math.sin(a)*r*.43,2.5);}
  ctx.restore();
}
export function drawTibbersAura(ctx:CanvasRenderingContext2D,m:SnapshotMinion,ip:InterpPos,clock:number){
  const r=m.summonAuraRadius;if(m.summon!=='tibbers'||!r||r<=0)return;
  ctx.save();ctx.translate(ip.x,ip.y);const g=ctx.createRadialGradient(0,0,0,0,0,r);
  g.addColorStop(0,'rgba(255,100,25,.14)');g.addColorStop(1,'rgba(255,100,25,.02)');ctx.fillStyle=g;circle(ctx,r);ctx.fill();
  ctx.strokeStyle='rgba(255,185,99,.65)';ctx.lineWidth=1.5;ctx.setLineDash([8,7]);circle(ctx,r);ctx.stroke();ctx.setLineDash([]);
  for(let i=0;i<8;i++){const a=clock*.85+i*tau/8;ctx.fillStyle=i%2?EMBER:FIRE;spark(ctx,Math.cos(a)*r*.72,Math.sin(a)*r*.72,2);}
  ctx.restore();
}
