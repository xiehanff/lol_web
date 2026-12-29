import type {AimPoint} from './aim';
import type {ActiveVfx} from './renderer';
const TAU=Math.PI*2,EDGE='#ce94ef',LIGHT='#f1ceff';
function ellipse(ctx:CanvasRenderingContext2D,x:number,y:number,r:number){if(r<=0)return;ctx.beginPath();ctx.arc(x,y,r,0,TAU);ctx.stroke();}
function rune(ctx:CanvasRenderingContext2D,r:number,offset=0,count=8){
 for(let i=0;i<count;i++){
  const a=i*TAU/count+offset;ctx.save();ctx.rotate(a);ctx.beginPath();ctx.moveTo(r-5,-3);ctx.lineTo(r,0);ctx.lineTo(r-5,3);ctx.stroke();ctx.restore();
 }
}
export function drawMorganaV2LineAim(ctx:CanvasRenderingContext2D,origin:AimPoint,angle:number,len:number,r:number){
 if(len<=0||r<=0)return;
 ctx.save();ctx.translate(origin.x,origin.y);ctx.rotate(angle);
 ctx.fillStyle='rgba(150,74,204,.12)';ctx.fillRect(0,-r,len,r*2);
 ctx.strokeStyle=EDGE;ctx.lineWidth=1.5;ctx.strokeRect(0,-r,len,2*r);
 ctx.strokeStyle=LIGHT;ctx.lineWidth=1;
 for(let x=40;x<len-8;x+=55){ctx.beginPath();ctx.moveTo(x-7,-r*.65);ctx.lineTo(x,0);ctx.lineTo(x-7,r*.65);ctx.stroke();}
 ctx.beginPath();ctx.moveTo(len,-r);ctx.lineTo(len,r);ctx.stroke();ctx.restore();
}
export function drawMorganaV2AreaAim(ctx:CanvasRenderingContext2D,x:number,y:number,r:number){
 if(r<=0)return;
 ctx.save();ctx.translate(x,y);ctx.fillStyle='rgba(120,57,164,.075)';ctx.beginPath();ctx.arc(0,0,r,0,TAU);ctx.fill();
 ctx.strokeStyle=EDGE;ctx.lineWidth=1.6;ellipse(ctx,0,0,r);rune(ctx,r,Math.PI/8,12);
 ctx.lineWidth=1;ctx.setLineDash([5,5]);ellipse(ctx,0,0,r*.84);ctx.setLineDash([]);
 ctx.restore();
}
export function drawMorganaV2ShieldAim(ctx:CanvasRenderingContext2D,x:number,y:number,r:number,valid:boolean){
 if(r<=0)return;ctx.save();ctx.translate(x,y);ctx.strokeStyle=valid?LIGHT:'#f28e86';ctx.lineWidth=1.5;ellipse(ctx,0,0,r);rune(ctx,r+1,Math.PI/4,4);
 ctx.fillStyle=ctx.strokeStyle;ctx.font='bold 11px sans-serif';ctx.textAlign='center';ctx.fillText(valid?'E · 抗控魔法盾':'E · 超出射程',0,r+14);ctx.restore();
}
export function drawMorganaV2Burst(ctx:CanvasRenderingContext2D,v:ActiveVfx,t:number):boolean{
 const tag=v.visual??'';if(!['morgana_p','morgana_q','morgana_e','morgana_r'].includes(tag))return false;
 const r=v.radius;if(!(r>0))return true;
 ctx.save();ctx.translate(v.x,v.y);ctx.globalAlpha=Math.max(0,1-t);ctx.strokeStyle=EDGE;
 if(v.kind==='hero_line'&&v.x2!==undefined&&v.y2!==undefined){
  const dx=v.x2-v.x,dy=v.y2-v.y,len=Math.hypot(dx,dy);ctx.rotate(Math.atan2(dy,dx));ctx.lineWidth=Math.min(r,5);
  ctx.beginPath();ctx.moveTo(0,0);ctx.lineTo(len,0);ctx.stroke();ctx.strokeStyle=LIGHT;ctx.lineWidth=1.8;
  for(let d=8;d<len;d+=13){ctx.beginPath();ctx.ellipse(d,0,6,Math.min(4,r*.45),d%2?.3:-.3,0,TAU);ctx.stroke();}
  ctx.translate(len,0);rune(ctx,r,Math.PI/8,8);ellipse(ctx,0,0,r);ctx.restore();return true;
 }
 ctx.fillStyle='rgba(78,33,124,.12)';ctx.beginPath();ctx.arc(0,0,r,0,TAU);ctx.fill();
 ctx.lineWidth=2.1;ellipse(ctx,0,0,r);ctx.strokeStyle=LIGHT;
 const shell=tag==='morgana_p'?r*(1-t*.72):r*(.32+t*.68);
 ellipse(ctx,0,0,shell);rune(ctx,shell,Math.PI/4+t,tag==='morgana_r'?12:6);
 ctx.restore();return true;
}
