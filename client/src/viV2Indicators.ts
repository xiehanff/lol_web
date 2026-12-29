// Hextech aim visuals. All dimensions come from existing SkillGeometry and
// terrain/target clipping; only paint and the E fan's target-aligned aim differ.
type Point={x:number;y:number};
const tau=Math.PI*2;
const core='#78e7f2',shine='#e7fdff',copper='#ffc19b',pink='#f884ac';
export interface ViDashPreview{
  origin:Point;angle:number;max:number;requested:number;length:number;halfWidth:number;charge?:number;
}
function clamp01(n:number){return Math.max(0,Math.min(1,n));}
export function drawViLockRange(ctx:CanvasRenderingContext2D,x:number,y:number,r:number,color=core){
  if(!(r>0))return;
  ctx.save();
  ctx.strokeStyle=color;ctx.lineWidth=1.4;ctx.globalAlpha=.66;
  ctx.setLineDash([10,6]);ctx.beginPath();ctx.arc(x,y,r,0,tau);ctx.stroke();ctx.setLineDash([]);
  for(let i=0;i<4;i++){
    const a=i*tau/4;
    ctx.lineWidth=2.8;ctx.beginPath();ctx.arc(x,y,r,a-.045,a+.045);ctx.stroke();
    ctx.beginPath();ctx.moveTo(x+Math.cos(a)*(r-6),y+Math.sin(a)*(r-6));ctx.lineTo(x+Math.cos(a)*(r+3),y+Math.sin(a)*(r+3));ctx.stroke();
  }
  ctx.restore();
}
export function drawViDashAim(ctx:CanvasRenderingContext2D,d:ViDashPreview){
  const {origin:o,angle,max,requested,length:len,halfWidth:half}=d;
  if(!(half>0)||!Number.isFinite(len)||len<0)return;
  if(d.charge===undefined)drawViLockRange(ctx,o.x,o.y,max);
  const charged=d.charge!==undefined&&d.charge>=.99;
  const tint=charged?copper:core;
  ctx.save();ctx.translate(o.x,o.y);ctx.rotate(angle);
  // The rails show the actual corridor (player radius + bonus radius). The
  // narrower inner ribbons are cosmetic; no stylized arrow widens the hit area.
  if(len>0){
    ctx.fillStyle='rgba(50,172,194,.12)';ctx.fillRect(0,-half,len,half*2);
    ctx.strokeStyle=tint;ctx.lineWidth=1.5;ctx.strokeRect(0,-half,len,half*2);
    ctx.save();ctx.beginPath();ctx.rect(0,-half,len,half*2);ctx.clip();
    ctx.strokeStyle='rgba(215,248,255,.58)';ctx.lineWidth=1;
    for(const sy of [-1,1]){
      ctx.beginPath();ctx.moveTo(0,sy*half*.67);ctx.lineTo(len,sy*half*.67);ctx.stroke();
      ctx.fillStyle=tint;
      for(let x=8;x<len;x+=18)ctx.fillRect(x,sy*half*.83-1,5,2);
    }
    ctx.lineWidth=2;ctx.strokeStyle=tint;
    for(let x=15;x<len;x+=34){
      const h=Math.min(half*.38,12);
      ctx.beginPath();ctx.moveTo(x-8,-h);ctx.lineTo(x,0);ctx.lineTo(x-8,h);ctx.stroke();
    }
    const tip=Math.min(20,len/2),w=Math.min(half*.57,14);
    ctx.fillStyle=shine;ctx.beginPath();ctx.moveTo(len,0);ctx.lineTo(len-tip,-w);ctx.lineTo(len-tip*.72,0);ctx.lineTo(len-tip,w);ctx.closePath();ctx.fill();
    ctx.restore();
  }
  // Show a blocked endpoint even when a champion already touches the caster.
  if(len<requested-1){
    ctx.strokeStyle=copper;ctx.lineWidth=1.4;ctx.setLineDash([5,7]);
    ctx.beginPath();ctx.moveTo(len,0);ctx.lineTo(requested,0);ctx.stroke();ctx.setLineDash([]);
    ctx.strokeStyle=pink;ctx.lineWidth=3;ctx.beginPath();ctx.moveTo(len,-half);ctx.lineTo(len,half);ctx.stroke();
  }
  ctx.restore();
  if(d.charge!==undefined){
    const ratio=clamp01(d.charge);
    ctx.save();ctx.translate(o.x,o.y+25);
    ctx.fillStyle='rgba(14,21,34,.91)';ctx.fillRect(-57,0,114,20);
    ctx.strokeStyle='#35566a';ctx.lineWidth=1;ctx.strokeRect(-57,0,114,20);
    ctx.fillStyle=charged?copper:core;ctx.fillRect(-55,15,110*ratio,3);
    ctx.fillStyle=shine;ctx.font='bold 11px monospace';ctx.textAlign='center';
    ctx.fillText(`${Math.round(ratio*100)}% · ${Math.round(len)}/${Math.round(max)}`,0,12);
    ctx.restore();
  }
}
export interface ViEmpowerPreview{caster:Point;origin:Point;angle:number;attackRange:number;range:number;halfAngle:number}
export function drawViEmpowerAim(ctx:CanvasRenderingContext2D,d:ViEmpowerPreview){
  drawViLockRange(ctx,d.caster.x,d.caster.y,d.attackRange,core);
  if(!(d.range>0&&d.halfAngle>0))return;
  ctx.save();ctx.translate(d.origin.x,d.origin.y);ctx.rotate(d.angle);
  ctx.beginPath();ctx.moveTo(0,0);ctx.arc(0,0,d.range,-d.halfAngle,d.halfAngle);ctx.closePath();
  ctx.fillStyle='rgba(253,153,112,.12)';ctx.fill();ctx.strokeStyle=copper;ctx.lineWidth=1.7;ctx.stroke();
  ctx.clip();
  for(let i=1;i<=3;i++){
    ctx.strokeStyle=i===3?shine:core;ctx.globalAlpha=.65-i*.07;
    ctx.beginPath();ctx.arc(0,0,d.range*i/4,-d.halfAngle,d.halfAngle);ctx.stroke();
  }
  ctx.globalAlpha=1;ctx.fillStyle=shine;ctx.fillRect(-3,-3,6,6);
  ctx.restore();
}
export function drawViTargetLock(ctx:CanvasRenderingContext2D,d:{caster:Point;target:Point;radius:number;inRange:boolean;valid:boolean}){
  const {caster,target,radius:r}=d,c=d.inRange?core:pink;
  ctx.save();ctx.strokeStyle=c;ctx.lineWidth=1.4;ctx.globalAlpha=.8;
  // The connector indicates selection, not a damage corridor or a predicted hit.
  if(d.valid){
    ctx.setLineDash([3,7]);ctx.beginPath();ctx.moveTo(caster.x,caster.y);ctx.lineTo(target.x,target.y);ctx.stroke();ctx.setLineDash([]);
  }
  ctx.translate(target.x,target.y);
  ctx.beginPath();ctx.arc(0,0,r,0,tau);ctx.stroke();
  for(let i=0;i<4;i++){
    const a=i*tau/4+Math.PI/4;
    ctx.rotate(a);ctx.lineWidth=3;
    ctx.beginPath();ctx.moveTo(r*.9,-5);ctx.lineTo(r*.9+5,0);ctx.lineTo(r*.9,5);ctx.stroke();ctx.rotate(-a);
  }
  ctx.font='bold 11px sans-serif';ctx.textAlign='center';ctx.fillStyle=c;
  ctx.fillText(d.valid?(d.inRange?'R 锁定':'R 超出范围'):'R 仅敌方英雄',0,r+14);
  ctx.restore();
}
