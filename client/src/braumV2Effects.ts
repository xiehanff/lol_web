import {softDisc} from './skillVisualField';
import type {ActiveVfx} from './renderer';
import type {SnapshotPlayer,SkillGeometry} from './protocol';
import type {SkillIndicatorFrame} from './skillIndicators';
import {direction,lineBridgeDistance} from './aim';
const tau=Math.PI*2,ice='#9ce9ff',bright='#f3ffff',dark='#367ba4';
const clamp=(x:number)=>Math.max(0,Math.min(1,x));
function ring(ctx:CanvasRenderingContext2D,r:number,start=0,end=tau){if(r<=0)return;ctx.beginPath();ctx.arc(0,0,r,start,end);ctx.stroke();}
export function iceShard(ctx:CanvasRenderingContext2D,x:number,y:number,s:number,angle:number){
  ctx.save();ctx.translate(x,y);ctx.rotate(angle);
  ctx.beginPath();ctx.moveTo(0,-s);ctx.lineTo(s*.58,-s*.22);ctx.lineTo(s*.36,s*.63);ctx.lineTo(-s*.42,s*.48);ctx.lineTo(-s*.6,-s*.25);ctx.closePath();
  ctx.fillStyle=dark;ctx.fill();ctx.strokeStyle=ice;ctx.lineWidth=1;ctx.stroke();
  ctx.fillStyle=bright;ctx.beginPath();ctx.moveTo(0,-s);ctx.lineTo(s*.27,-s*.2);ctx.lineTo(0,s*.4);ctx.lineTo(-s*.29,-s*.1);ctx.closePath();ctx.fill();ctx.restore();
}
export function drawBraumV2Burst(ctx:CanvasRenderingContext2D,v:ActiveVfx,progress:number):boolean{
  if(!['braum_p','braum_w','braum_e'].includes(v.visual??'')||v.radius<=0)return false;
  const r=v.radius,t=clamp(progress),fade=1-t;
  ctx.save();ctx.translate(v.x,v.y);
  softDisc(ctx,0,0,r,ice,fade*.23);ctx.globalAlpha=.85*fade;
  ctx.beginPath();ctx.arc(0,0,r,0,tau);ctx.fillStyle='rgba(115,201,241,.1)';ctx.fill();ctx.clip();
  ctx.lineWidth=3;ctx.strokeStyle=bright;ring(ctx,r*(.15+.8*t));
  for(let i=0;i<(v.visual==='braum_p'?8:5);i++){
    const a=i*tau/(v.visual==='braum_p'?8:5),dist=r*(.24+.68*t);
    ctx.globalAlpha=.85*fade;
    iceShard(ctx,Math.cos(a)*dist,Math.sin(a)*dist,Math.min(7,r*.24),a+t*.4);
    if(v.visual==='braum_p'){ctx.strokeStyle=bright;ctx.lineWidth=1.5;ctx.beginPath();ctx.moveTo(Math.cos(a)*dist*.3,Math.sin(a)*dist*.3);ctx.lineTo(Math.cos(a)*dist,Math.sin(a)*dist);ctx.stroke();}
  }
  ctx.restore();return true;
}
export function drawBraumV2Resistance(ctx:CanvasRenderingContext2D,p:SnapshotPlayer,ip:{x:number;y:number;z:number},clock:number){
  if(p.championId!=='braum'||!p.alive||!p.skills.W.active)return;
  ctx.save();ctx.translate(ip.x,ip.y-ip.z);ctx.strokeStyle=ice;ctx.lineWidth=2;ctx.globalAlpha=.65;
  ctx.beginPath();ctx.ellipse(0,1,27,13,0,0,tau);ctx.stroke();
  for(let i=0;i<4;i++){const a=i*tau/4+clock*.7;iceShard(ctx,Math.cos(a)*27,Math.sin(a)*13,4,a);}
  ctx.restore();
}
export function drawBraumV2LineAim(ctx:CanvasRenderingContext2D,owner:SkillIndicatorFrame,me:SnapshotPlayer,skill:string,g:SkillGeometry):boolean{
  if(me.championId!=='braum'||!['Q','R'].includes(skill))return false;
  const point=owner.mouseInCanvas?owner.cursor:{x:me.x+Math.cos(me.facing)*g.range,y:me.y+Math.sin(me.facing)*g.range},d=direction(me,point,me.facing);
  const length=g.wallMargin!==undefined?lineBridgeDistance(owner.map,me.x,me.y,d.dx,d.dy,g.range,g.wallMargin):g.range,r=g.corridorRadius??8;
  ctx.save();ctx.translate(me.x,me.y);ctx.rotate(Math.atan2(d.dy,d.dx));
  ctx.fillStyle=skill==='R'?'rgba(147,217,247,.13)':'rgba(99,205,249,.08)';ctx.fillRect(0,-r,length,r*2);
  ctx.strokeStyle=ice;ctx.lineWidth=1.5;ctx.strokeRect(0,-r,length,r*2);
  ctx.strokeStyle=bright;ctx.setLineDash([9,8]);ctx.beginPath();ctx.moveTo(0,0);ctx.lineTo(length,0);ctx.stroke();ctx.setLineDash([]);
  for(let x=25;x<length-8;x+=38){ctx.strokeStyle=ice;ctx.beginPath();ctx.moveTo(x-5,-Math.min(r*.55,9));ctx.lineTo(x+2,0);ctx.lineTo(x-5,Math.min(r*.55,9));ctx.stroke();}
  if(skill==='R')for(let x=22;x<length-8;x+=64)for(const sign of [-1,1])iceShard(ctx,x,sign*r*.72,Math.min(4,r*.16),0);
  ctx.restore();return true;
}
