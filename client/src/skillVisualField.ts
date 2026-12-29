/** Cosmetic, edge-feathered fields. Geometry guides and danger telegraphs
 * use their own drawing paths; these helpers never stroke a hitbox outline. */
export function softDisc(ctx:CanvasRenderingContext2D,x:number,y:number,r:number,color:string,opacity=.3):void{
 if(r<=0)return;ctx.save();ctx.globalAlpha*=opacity;
 const g=ctx.createRadialGradient(x,y,0,x,y,r);g.addColorStop(0,color);g.addColorStop(.45,color);g.addColorStop(1,'transparent');
 ctx.fillStyle=g;ctx.fillRect(x-r,y-r,r*2,r*2);ctx.restore();
}
export function softCorridor(ctx:CanvasRenderingContext2D,length:number,r:number,color:string,opacity=.35):void{
 if(length<=0||r<=0)return;ctx.save();ctx.globalAlpha*=opacity;
 const g=ctx.createLinearGradient(0,-r,0,r);g.addColorStop(0,'transparent');g.addColorStop(.36,color);g.addColorStop(.64,color);g.addColorStop(1,'transparent');
 ctx.fillStyle=g;ctx.fillRect(0,-r,length,r*2);ctx.restore();
}
