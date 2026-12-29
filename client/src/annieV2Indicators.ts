import {drawRangeCircle} from './indicatorPrimitives';
export function drawAnnieConeAim(ctx:CanvasRenderingContext2D,x:number,y:number,a:number,r:number,half:number,ready:boolean){
  if(!(r>0&&half>0))return;const color=ready?'#ffe2a6':'#ffad78';
  ctx.save();ctx.translate(x,y);ctx.rotate(a);ctx.beginPath();ctx.moveTo(0,0);ctx.arc(0,0,r,-half,half);ctx.closePath();
  ctx.fillStyle=ready?'rgba(255,209,110,.18)':'rgba(255,112,54,.12)';ctx.fill();ctx.strokeStyle=color;ctx.lineWidth=1.8;ctx.stroke();ctx.clip();
  ctx.globalAlpha=.65;ctx.setLineDash([6,5]);for(let n=1;n<=3;n++){ctx.beginPath();ctx.arc(0,0,r*n/3,-half,half);ctx.stroke();}ctx.setLineDash([]);ctx.restore();
}
export function drawAnnieSummonAim(ctx:CanvasRenderingContext2D,x:number,y:number,r:number,ready:boolean){
  if(!(r>0))return;drawRangeCircle(ctx,x,y,r,ready?'#ffda94':'#ff9864','rgba(255,115,49,.11)');
  ctx.save();ctx.translate(x,y);ctx.strokeStyle='#ffe0a2';ctx.lineWidth=2;ctx.setLineDash([5,7]);ctx.beginPath();ctx.arc(0,0,r*.7,0,Math.PI*2);ctx.stroke();ctx.restore();
}
