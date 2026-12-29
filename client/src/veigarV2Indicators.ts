import {drawRangeCircle} from './indicatorPrimitives';
/** The cage center is safe; display its rim, not a filled disk. */
export function drawVeigarGroundAim(ctx:CanvasRenderingContext2D,x:number,y:number,r:number,cage:boolean){
 if(!(r>0))return;
 drawRangeCircle(ctx,x,y,r,'#d7b7ff',cage?'rgba(0,0,0,0)':'rgba(141,83,208,.12)');
 ctx.save();ctx.translate(x,y);ctx.strokeStyle='#c297ff';ctx.lineWidth=1.5;
 if(cage){ctx.setLineDash([4,5]);ctx.beginPath();ctx.arc(0,0,r,0,Math.PI*2);ctx.stroke();ctx.setLineDash([]);
  for(let i=0;i<12;i++){const a=i*Math.PI/6,px=Math.cos(a)*r,py=Math.sin(a)*r;ctx.fillStyle='#e7c9ff';ctx.fillRect(px-2,py-2,4,4);}
 }else{ctx.setLineDash([6,6]);ctx.beginPath();ctx.arc(0,0,r*.72,0,Math.PI*2);ctx.stroke();}
 ctx.restore();
}
export function drawVeigarLineAim(ctx:CanvasRenderingContext2D,x:number,y:number,a:number,len:number,half:number){
 if(!(len>0&&half>0))return;ctx.save();ctx.translate(x,y);ctx.rotate(a);
 ctx.fillStyle='rgba(141,83,208,.15)';ctx.fillRect(0,-half,len,2*half);ctx.strokeStyle='#d7b7ff';ctx.lineWidth=1.5;ctx.strokeRect(0,-half,len,2*half);
 ctx.beginPath();ctx.rect(0,-half,len,2*half);ctx.clip();ctx.setLineDash([7,6]);ctx.beginPath();ctx.moveTo(0,0);ctx.lineTo(len,0);ctx.stroke();ctx.setLineDash([]);ctx.restore();
}
