/** Shape dimensions remain supplied by SkillGeometry and groundSpellPoint. */
export function drawLuxLineAim(ctx:CanvasRenderingContext2D,x:number,y:number,angle:number,len:number,half:number,skill:string):void{
  if(!(len>0&&half>0))return;
  const color=skill==='W'?'#a6e1ff':'#ffe5a0';
  ctx.save();ctx.translate(x,y);ctx.rotate(angle);
  const g=ctx.createLinearGradient(0,0,len,0);g.addColorStop(0,'rgba(255,234,176,.05)');g.addColorStop(1,skill==='W'?'rgba(130,205,255,.21)':'rgba(255,222,130,.20)');
  ctx.fillStyle=g;ctx.fillRect(0,-half,len,2*half);ctx.strokeStyle=color;ctx.lineWidth=1.7;ctx.strokeRect(0,-half,len,2*half);
  ctx.save();ctx.beginPath();ctx.rect(0,-half,len,half*2);ctx.clip();ctx.globalAlpha=.72;
  ctx.setLineDash(skill==='W'?[8,7]:[15,7]);ctx.beginPath();ctx.moveTo(0,0);ctx.lineTo(len,0);ctx.stroke();ctx.setLineDash([]);
  for(let p=28;p<len-10;p+=Math.max(35,len/12)){const size=Math.min(5,half*.45);ctx.beginPath();ctx.moveTo(p-size,-size);ctx.lineTo(p,0);ctx.lineTo(p-size,size);ctx.stroke();
    if(skill==='W'){ctx.beginPath();ctx.moveTo(p+size,half*.68-size*.55);ctx.lineTo(p,half*.68);ctx.lineTo(p+size,half*.68+size*.55);ctx.stroke();}
  }
  ctx.restore();ctx.restore();
}
export function drawLuxGroundAim(ctx:CanvasRenderingContext2D,x:number,y:number,r:number):void{
  if(!(r>0))return;ctx.save();ctx.translate(x,y);
  ctx.fillStyle='rgba(255,221,129,.12)';ctx.strokeStyle='#ffe6a1';ctx.lineWidth=1.8;
  ctx.beginPath();ctx.arc(0,0,r,0,Math.PI*2);ctx.fill();ctx.stroke();
  ctx.globalAlpha=.65;ctx.setLineDash([6,7]);ctx.beginPath();ctx.arc(0,0,r*.74,0,Math.PI*2);ctx.stroke();ctx.setLineDash([]);
  for(let i=0;i<4;i++){const a=i*Math.PI/2;ctx.beginPath();ctx.arc(0,0,r,a-.12,a+.12);ctx.lineWidth=4;ctx.stroke();}
  ctx.restore();
}
