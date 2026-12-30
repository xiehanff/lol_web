const TAU=Math.PI*2;
/** Rounded, forward-facing stylized droplet. Eight small facets are cheap
 * enough for dense fire, with a contrasting round core and no outline. */
export function rapidFireDrop(ctx:CanvasRenderingContext2D,x:number,y:number,len:number,r:number,outer:string,inner?:string,compactCore=false):void{
  ctx.beginPath();ctx.moveTo(x-len,y);
  ctx.lineTo(x-r*1.4,y-r*.75);ctx.lineTo(x-r*.12,y-r);
  ctx.lineTo(x+r*.82,y-r*.68);ctx.lineTo(x+r*1.35,y);
  ctx.lineTo(x+r*.82,y+r*.68);ctx.lineTo(x-r*.12,y+r);
  ctx.lineTo(x-r*1.4,y+r*.75);ctx.closePath();ctx.fillStyle=outer;ctx.fill();
  if(inner){ctx.beginPath();ctx.ellipse(compactCore?x:x+r*.12,y,r*(compactCore?.66:.74),r*(compactCore?.48:.56),0,0,TAU);ctx.fillStyle=inner;ctx.fill();}
}
