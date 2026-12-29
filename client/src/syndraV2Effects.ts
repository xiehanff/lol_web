import type {ActiveVfx} from './renderer';
import type {SnapshotProjectile,SnapshotZone} from './protocol';
const EDGE='#d6afff',VIOLET='#a674ff',DARK='#251333',tau=Math.PI*2;
const clamp=(n:number)=>Math.max(0,Math.min(1,n));
function circle(ctx:CanvasRenderingContext2D,r:number){ctx.beginPath();ctx.arc(0,0,r,0,tau);}
function diamond(ctx:CanvasRenderingContext2D,x:number,y:number,r:number){ctx.beginPath();ctx.moveTo(x,y-r);ctx.lineTo(x+r,y);ctx.lineTo(x,y+r);ctx.lineTo(x-r,y);ctx.closePath();}
export function drawSyndraV2Sphere(ctx:CanvasRenderingContext2D,r:number,clock:number){
  if(!(r>0))return;ctx.save();circle(ctx,r);ctx.fillStyle=DARK;ctx.fill();ctx.strokeStyle=EDGE;ctx.lineWidth=1.5;ctx.stroke();ctx.clip();
  const g=ctx.createRadialGradient(-r*.25,-r*.36,0,0,0,r);g.addColorStop(0,'#f5d9ff');g.addColorStop(.22,'#9d6ee1');g.addColorStop(.55,'#4a2870');g.addColorStop(1,'#160d26');
  ctx.fillStyle=g;circle(ctx,r);ctx.fill();ctx.strokeStyle=VIOLET;ctx.lineWidth=1.5;
  ctx.beginPath();ctx.ellipse(0,0,r*.86,r*.34,clock*.8,0,tau);ctx.stroke();ctx.beginPath();ctx.ellipse(0,0,r*.79,r*.3,-clock*.5,0,tau);ctx.stroke();
  ctx.fillStyle=EDGE;diamond(ctx,-r*.25,-r*.25,Math.max(1,r*.14));ctx.fill();ctx.restore();
}
export function drawSyndraV2Projectile(ctx:CanvasRenderingContext2D,p:SnapshotProjectile,clock:number):boolean{
  const v=p.visual??'';if(!['syndra_e_sphere','syndra_r','syndra_aa'].includes(v))return false;
  const r=p.radius;if(!(r>0))return true;ctx.save();
  if(v!=='syndra_aa'){ctx.strokeStyle='rgba(180,105,255,.48)';ctx.lineWidth=Math.max(2,r*.26);for(let i=0;i<3;i++){ctx.beginPath();ctx.moveTo(-r*.6,i*r*.4-r*.4);ctx.lineTo(-r*(2.5+i*.5),i*r*.2-r*.2);ctx.stroke();}}
  drawSyndraV2Sphere(ctx,r,clock);ctx.restore();return true;
}
export function drawSyndraV2Zone(ctx:CanvasRenderingContext2D,z:SnapshotZone,clock:number):boolean{
  if(!['syndra_sphere','syndra_q_warning','syndra_w_warning','syndra_w_minion_warning','syndra_r_charge'].includes(z.visual))return false;
  const r=z.radius;if(!(r>0))return true;const left=z.duration>0?clamp(z.remaining/z.duration):0;
  ctx.save();ctx.translate(z.x,z.y);
  if(z.visual==='syndra_sphere'){
    drawSyndraV2Sphere(ctx,r*.9,clock);ctx.strokeStyle=EDGE;ctx.lineWidth=2.5;ctx.beginPath();ctx.arc(0,0,r,-Math.PI/2,-Math.PI/2+tau*left);ctx.stroke();
  }else{
    circle(ctx,r);ctx.fillStyle='rgba(137,75,210,.15)';ctx.fill();ctx.strokeStyle=EDGE;ctx.lineWidth=1.7;ctx.setLineDash([5,4]);ctx.stroke();ctx.setLineDash([]);ctx.clip();
    ctx.strokeStyle=VIOLET;ctx.lineWidth=3;circle(ctx,r*(.18+.75*(1-left)));ctx.stroke();
    ctx.lineWidth=1.5;ctx.strokeStyle=EDGE;for(let i=0;i<4;i++){const a=i*tau/4+clock*.2;ctx.beginPath();ctx.arc(0,0,r*.75,a-.15,a+.15);ctx.stroke();}
    if(z.visual.includes('minion')){ctx.fillStyle=EDGE;ctx.fillRect(-4,-r*.35,8,r*.22);ctx.beginPath();ctx.moveTo(-7,-r*.15);ctx.lineTo(0,r*.04);ctx.lineTo(7,-r*.15);ctx.stroke();}
    else drawSyndraV2Sphere(ctx,Math.min(11,r*.25),clock);
  }
  ctx.restore();return true;
}
export function drawSyndraV2Burst(ctx:CanvasRenderingContext2D,v:ActiveVfx,progress:number):boolean{
  if(!['syndra_q','syndra_w','syndra_e'].includes(v.visual??''))return false;
  const t=clamp(progress),r=v.radius;if(!(r>0))return true;ctx.save();ctx.translate(v.x,v.y);ctx.globalAlpha=1-t;
  if(v.visual==='syndra_e'){
    const half=v.halfAngle??0;if(!(half>0)){ctx.restore();return true;}
    ctx.rotate(v.angle??0);ctx.beginPath();ctx.moveTo(0,0);ctx.arc(0,0,r,-half,half);ctx.closePath();ctx.fillStyle='rgba(137,75,210,.20)';ctx.fill();ctx.strokeStyle=EDGE;ctx.lineWidth=1.5;ctx.stroke();ctx.clip();
    for(let i=0;i<3;i++){const d=r*clamp(.2+t*1.1-i*.16);if(d>0){ctx.strokeStyle=[EDGE,VIOLET,'#62409a'][i];ctx.lineWidth=[2,8,13][i];ctx.beginPath();ctx.arc(0,0,d,-half,half);ctx.stroke();}}
    for(let i=0;i<12;i++){const a=(i/11*2-1)*half*.91,d=r*(.18+.74*t)*(.65+.3*(i%3)/2);ctx.fillStyle=EDGE;diamond(ctx,Math.cos(a)*d,Math.sin(a)*d,2);ctx.fill();}
  }else{
    circle(ctx,r);ctx.fillStyle='rgba(137,75,210,.23)';ctx.fill();ctx.strokeStyle=EDGE;ctx.lineWidth=1.5;ctx.stroke();ctx.clip();
    ctx.strokeStyle=VIOLET;ctx.lineWidth=7;circle(ctx,r*(.20+.72*t));ctx.stroke();ctx.strokeStyle=EDGE;ctx.lineWidth=2;circle(ctx,r*(.20+.72*t));ctx.stroke();
    for(let i=0;i<12;i++){const a=i*tau/12+t*.7,d=r*(.16+.73*t);ctx.fillStyle=i%2?EDGE:VIOLET;diamond(ctx,Math.cos(a)*d,Math.sin(a)*d,Math.max(1,3*(1-t)));ctx.fill();}
  }
  ctx.restore();return true;
}
