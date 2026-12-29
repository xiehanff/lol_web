export function drawRangeCircle(ctx:CanvasRenderingContext2D,x:number,y:number,r:number,color:string,fill:string):void{
  if (r<=0) return;
  ctx.save();
  ctx.fillStyle=fill;ctx.beginPath();ctx.arc(x,y,r,0,Math.PI*2);ctx.fill();
  ctx.strokeStyle=color;ctx.lineWidth=1.6;ctx.stroke();
  ctx.globalAlpha=.55;ctx.lineWidth=3;
  for (let i=0;i<4;i++) {const a=i*Math.PI/2;ctx.beginPath();ctx.arc(x,y,r,a-.08,a+.08);ctx.stroke();}
  ctx.restore();
}
