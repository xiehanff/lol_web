import {softDisc} from './skillVisualField';
import type {ActiveVfx} from './renderer';
import type {SnapshotPlayer,SkillGeometry} from './protocol';
import type {SkillIndicatorFrame} from './skillIndicators';
import {direction,lineBridgeDistance} from './aim';
const tau=Math.PI*2,ice='#9ce9ff',bright='#f3ffff';
const clamp=(x:number)=>Math.max(0,Math.min(1,x));
export function iceShard(ctx:CanvasRenderingContext2D,x:number,y:number,s:number,angle:number){
  ctx.save();ctx.translate(x,y);ctx.rotate(angle);
  ctx.beginPath();ctx.moveTo(0,-s);ctx.lineTo(s*.52,-s*.07);ctx.lineTo(s*.22,s*.7);ctx.lineTo(-s*.46,s*.36);ctx.lineTo(-s*.6,-s*.25);ctx.closePath();
  ctx.fillStyle='#448dbe';ctx.fill();
  ctx.fillStyle=bright;ctx.beginPath();ctx.moveTo(0,-s);ctx.lineTo(s*.27,-s*.2);ctx.lineTo(0,s*.4);ctx.lineTo(-s*.29,-s*.1);ctx.closePath();ctx.fill();ctx.restore();
}
export function drawBraumV2Burst(ctx:CanvasRenderingContext2D,v:ActiveVfx,progress:number):boolean{
  if(!['braum_p','braum_w','braum_e'].includes(v.visual??'')||v.radius<=0)return false;
  const r=v.radius,t=clamp(progress),fade=1-t,impact=v.visual==='braum_p',count=impact?9:6;
  ctx.save();ctx.translate(v.x,v.y);
  softDisc(ctx,0,0,r*.82,impact?bright:ice,fade*.43);ctx.globalAlpha=.9*fade;
  for(let i=0;i<count;i++){
    const a=i*tau/count+.18*(i%2),dist=r*(.2+(.48+.11*(i%3))*t);
    iceShard(ctx,Math.cos(a)*dist,Math.sin(a)*dist,Math.min(7,r*.22)*(1-.42*t),a+1.5+t*.45);
  }
  ctx.restore();return true;
}
export function drawBraumV2Resistance(ctx:CanvasRenderingContext2D,p:SnapshotPlayer,ip:{x:number;y:number;z:number},clock:number){
  if(p.championId!=='braum'||!p.alive||!p.skills.W.active)return;
  ctx.save();ctx.translate(ip.x,ip.y-ip.z);
  softDisc(ctx,0,-14,26,ice,.16);
  for(let i=0;i<4;i++){
    const t=(clock*.8+i*.25)%1,a=i*tau/4;
    ctx.globalAlpha=.65*Math.sin(Math.PI*t);
    iceShard(ctx,Math.cos(a)*24,-8-23*t+Math.sin(a)*9,3.5,a);
  }
  ctx.restore();
}
export function drawBraumV2LineAim(ctx:CanvasRenderingContext2D,owner:SkillIndicatorFrame,me:SnapshotPlayer,skill:string,g:SkillGeometry):boolean{
  if(me.championId!=='braum'||!['Q','R'].includes(skill))return false;
  const point=owner.mouseInCanvas?owner.cursor:{x:me.x+Math.cos(me.facing)*g.range,y:me.y+Math.sin(me.facing)*g.range},d=direction(me,point,me.facing);
  const length=g.wallMargin!==undefined?lineBridgeDistance(owner.map,me.x,me.y,d.dx,d.dy,g.range,g.wallMargin):g.range,r=g.corridorRadius??8;
  ctx.save();ctx.translate(me.x,me.y);ctx.rotate(Math.atan2(d.dy,d.dx));
  const field=ctx.createLinearGradient(0,-r,0,r);
  field.addColorStop(0,'rgba(100,211,255,.21)');field.addColorStop(.5,'rgba(100,211,255,.03)');field.addColorStop(1,'rgba(100,211,255,.21)');
  ctx.fillStyle=field;ctx.fillRect(0,-r,length,r*2);
  ctx.strokeStyle=ice;ctx.lineWidth=1.3;ctx.strokeRect(0,-r,length,r*2);
  ctx.strokeStyle=bright;ctx.lineWidth=2;ctx.beginPath();ctx.moveTo(length-9,-Math.min(r*.65,9));ctx.lineTo(length,0);ctx.lineTo(length-9,Math.min(r*.65,9));ctx.stroke();
  ctx.restore();return true;
}
