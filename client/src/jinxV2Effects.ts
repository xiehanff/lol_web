import type {SnapshotPlayer,SnapshotProjectile} from './protocol';
import type {AimPoint} from './aim';
import type {InterpPos} from './renderer';
const TAU=Math.PI*2;
const arc=(ctx:CanvasRenderingContext2D,x:number,y:number,r:number,start=0,end=TAU)=>{
  ctx.beginPath();ctx.arc(x,y,r,start,end);ctx.stroke();
};
/** Decorative art uses the exact authoritative line bounds. */
export function drawJinxLineAim(ctx:CanvasRenderingContext2D,origin:AimPoint,angle:number,len:number,half:number,rocket:boolean){
  if(len<=0||half<=0)return;
  const edge=rocket?'#ffb06b':'#f58acb',core=rocket?'#ffe3ac':'#ffe0f3';
  ctx.save();ctx.translate(origin.x,origin.y);ctx.rotate(angle);
  ctx.fillStyle=rocket?'rgba(255,154,94,.12)':'rgba(233,107,188,.11)';ctx.fillRect(0,-half,len,2*half);
  ctx.strokeStyle=edge;ctx.lineWidth=1.5;ctx.strokeRect(0,-half,len,2*half);
  ctx.strokeStyle=core;ctx.setLineDash([6,9]);ctx.beginPath();ctx.moveTo(0,0);ctx.lineTo(len,0);ctx.stroke();ctx.setLineDash([]);
  for(let x=36;x<len-10;x+=56){ctx.beginPath();ctx.moveTo(x-8,-half*.65);ctx.lineTo(x,0);ctx.lineTo(x-8,half*.65);ctx.stroke();}
  ctx.beginPath();ctx.moveTo(len,-half);ctx.lineTo(len,half);ctx.stroke();
  ctx.restore();
}
export function drawJinxTrapAim(ctx:CanvasRenderingContext2D,x:number,y:number,r:number){
  if(r<=0)return;
  ctx.save();ctx.fillStyle='rgba(228,105,166,.045)';ctx.beginPath();ctx.arc(x,y,r,0,TAU);ctx.fill();
  ctx.strokeStyle='rgba(255,184,219,.9)';ctx.lineWidth=1.5;ctx.setLineDash([5,5]);arc(ctx,x,y,r);ctx.setLineDash([]);
  const tooth=Math.min(5,r*.16);
  for(let i=0;i<8;i++){const a=i*TAU/8;ctx.beginPath();ctx.moveTo(x+Math.cos(a-.06)*r,y+Math.sin(a-.06)*r);ctx.lineTo(x+Math.cos(a)*(r-tooth),y+Math.sin(a)*(r-tooth));ctx.lineTo(x+Math.cos(a+.06)*r,y+Math.sin(a+.06)*r);ctx.stroke();}
  ctx.strokeStyle='#e7b4b9';ctx.lineWidth=.9;ctx.strokeRect(x-5,y-3,10,6);
  ctx.restore();
}
/** The charge lamp / three stack gauge are cosmetic status marks, not hit areas. */
export function drawJinxV2Aura(ctx:CanvasRenderingContext2D,p:SnapshotPlayer,ip:InterpPos,clock:number){
  if(p.championId!=='jinx'||!p.alive)return;
  ctx.save();ctx.translate(ip.x,ip.y);
  if(p.skills.passiveActive){
    ctx.strokeStyle='#f7a7e2';ctx.lineWidth=2;ctx.setLineDash([7,9]);ctx.lineDashOffset=clock*45;
    arc(ctx,0,0,p.radius+6);ctx.setLineDash([]);
    const a=p.facing+Math.PI;
    for(let i=0;i<4;i++){const t=(clock*4+i*.25)%1,r=p.radius+4+t*18;ctx.fillStyle=i%2?'#74eafb':'#f6a1dc';ctx.globalAlpha=1-t;ctx.fillRect(Math.cos(a+(i%2?.28:-.28))*r,Math.sin(a+(i%2?.28:-.28))*r,3,3);}
  }
  const q=p.skills.Q;
  ctx.globalAlpha=1;ctx.translate(0,p.radius+10);
  if(q.active){ctx.fillStyle='#262c42';ctx.fillRect(-9,-4,18,8);ctx.fillStyle='#f7b175';ctx.fillRect(-6,-1,12,2);ctx.fillRect(3,-3,3,6);}
  else if((q.charges??0)>0){for(let i=0;i<(q.maxCharges??3);i++){ctx.fillStyle=i<(q.charges??0)?'#f39bd5':'#364152';ctx.fillRect(-9+i*7,-3,5,4);}}
  ctx.restore();
}
export function drawJinxRocketV2(ctx:CanvasRenderingContext2D,p:SnapshotProjectile){
  if(p.visual!=='jinx_rocket_aa'&&p.visual!=='jinx_r')return false;
  const r=p.radius,ultimate=p.visual==='jinx_r';if(r<=0)return false;
  ctx.save();
  // Projectile body stays inside the projectile's transverse authority radius.
  const length=r*(ultimate?3.7:2.6);
  ctx.fillStyle='#242c3a';ctx.beginPath();ctx.moveTo(-length,-r*.62);ctx.lineTo(-r*.3,-r*.9);ctx.lineTo(r,0);ctx.lineTo(-r*.3,r*.9);ctx.lineTo(-length,r*.62);ctx.closePath();ctx.fill();
  ctx.fillStyle='#477f86';ctx.fillRect(-length+r*.2,-r*.52,length-r*.1,r*1.04);
  ctx.fillStyle='#b7e4dd';ctx.fillRect(-length*.7,-r*.4,length*.48,r*.2);
  ctx.fillStyle='#ef8eba';for(const s of [-1,1]){ctx.beginPath();ctx.moveTo(-length,s*r*.45);ctx.lineTo(-length*.82,s*r);ctx.lineTo(-length*.45,s*r*.42);ctx.fill();}
  ctx.fillStyle='#ed9b70';ctx.beginPath();ctx.moveTo(-length,0);ctx.lineTo(-length-r*1.45,-r*.4);ctx.lineTo(-length-r*.9,0);ctx.lineTo(-length-r*1.45,r*.4);ctx.closePath();ctx.fill();
  ctx.fillStyle='#fff5d0';ctx.fillRect(-length-r*.65,-r*.2,r*.65,r*.4);
  if(ultimate){ctx.fillStyle='#283144';ctx.fillRect(-r*.05,-r*.43,r*.63,r*.86);ctx.fillStyle='#fff2c1';for(let i=0;i<3;i++){ctx.fillRect(-r*.06+i*r*.2,-r*.42,r*.11,r*.22);ctx.fillRect(-r*.06+i*r*.2,r*.2,r*.11,r*.22);}}
  ctx.restore();return true;
}
