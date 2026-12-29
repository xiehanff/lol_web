import {drawRangeCircle} from './indicatorPrimitives';
export function drawSyndraGroundAim(ctx:CanvasRenderingContext2D,x:number,y:number,r:number,picking:boolean){
 if(!(r>0))return;drawRangeCircle(ctx,x,y,r,picking?'#d4b8ff':'#b987ff',picking?'rgba(165,127,229,.08)':'rgba(137,75,210,.14)');
 ctx.save();ctx.translate(x,y);ctx.strokeStyle='#e4c9ff';ctx.lineWidth=1.5;ctx.setLineDash([4,5]);ctx.beginPath();ctx.arc(0,0,r*.72,0,Math.PI*2);ctx.stroke();ctx.setLineDash([]);
 for(let i=0;i<4;i++){const a=i*Math.PI/2;ctx.beginPath();ctx.moveTo(Math.cos(a)*r*.84,Math.sin(a)*r*.84);ctx.lineTo(Math.cos(a)*r,Math.sin(a)*r);ctx.stroke();}ctx.restore();
}
export function drawSyndraConeAim(ctx:CanvasRenderingContext2D,x:number,y:number,a:number,r:number,half:number){
 if(!(r>0&&half>0))return;ctx.save();ctx.translate(x,y);ctx.rotate(a);ctx.beginPath();ctx.moveTo(0,0);ctx.arc(0,0,r,-half,half);ctx.closePath();ctx.fillStyle='rgba(137,75,210,.14)';ctx.fill();ctx.strokeStyle='#d6afff';ctx.lineWidth=1.7;ctx.stroke();ctx.clip();
 ctx.setLineDash([8,5]);ctx.globalAlpha=.65;for(let i=1;i<=3;i++){ctx.beginPath();ctx.arc(0,0,r*i/3,-half,half);ctx.stroke();}ctx.restore();
}
