import {instantQVisualLine} from './instantQVisualLine';
import {softCorridor,softDisc} from './skillVisualField';
import type {ActiveVfx} from './renderer';
import type {SnapshotZone} from './protocol';
const GOLD='#eebc6d',WHITE='#fff1bc',RED='#d8694e',TAU=Math.PI*2;
function circle(ctx:CanvasRenderingContext2D,r:number,color:string,width:number,start=0,end=TAU){
 ctx.beginPath();ctx.arc(0,0,r,start,end);ctx.strokeStyle=color;ctx.lineWidth=width;ctx.stroke();
}
function spear(ctx:CanvasRenderingContext2D,x:number,y:number,len:number,w:number,color:string){
 ctx.fillStyle=color;ctx.fillRect(x-len*.55,y-1,len*.55,2);
 ctx.beginPath();ctx.moveTo(x+len,y);ctx.lineTo(x-len*.1,y-w);ctx.lineTo(x,y);ctx.lineTo(x-len*.1,y+w);ctx.closePath();ctx.fill();
}
export function drawPantheonV2Burst(ctx:CanvasRenderingContext2D,v:ActiveVfx,progress:number):boolean{
 if(!v.visual?.startsWith('pantheon_'))return false;
 const t=Math.max(0,Math.min(1,progress)),r=v.radius,fade=1-t;
 if(!(r>0))return true;ctx.save();ctx.translate(v.x,v.y);ctx.globalAlpha=fade;
 if(v.kind==='hero_line'){
   const line=instantQVisualLine(v);
   const dx=line?.dx??(v.x2??v.x)-v.x,dy=line?.dy??(v.y2??v.y)-v.y,l=line?.length??Math.hypot(dx,dy);
   if(line)ctx.translate(line.start.x-v.x,line.start.y-v.y);
   ctx.rotate(Math.atan2(dy,dx));softCorridor(ctx,l,r,GOLD,.38);spear(ctx,l*(.35+.5*t),0,Math.min(l*.15,28),r*.65,WHITE);
   for(let i=1;i<=4;i++)spear(ctx,l*i/5,(i%2?-1:1)*r*.48,6,2,GOLD);
 }else if(v.kind==='hero_cone'){
   const h=v.halfAngle??0;ctx.rotate(v.angle??0);
   ctx.beginPath();ctx.moveTo(0,0);ctx.arc(0,0,r,-h,h);ctx.closePath();ctx.fillStyle='rgba(238,188,109,.14)';ctx.fill();ctx.clip();
   circle(ctx,r*(.35+.6*t),GOLD,6,-h,h);
   for(let i=0;i<5;i++){const a=-h+(i+.5)*2*h/5;ctx.save();ctx.rotate(a);spear(ctx,r*(.25+.45*t),0,12,3,WHITE);ctx.restore();}
 }else if(v.kind==='hero_area'){
   if(v.visual==='pantheon_r'){
     ctx.fillStyle='rgba(213,92,62,.13)';ctx.beginPath();ctx.arc(0,0,r,0,TAU);ctx.fill();
     circle(ctx,r*(.4+.6*t),RED,9);circle(ctx,r*(.35+.6*t),WHITE,2);
     for(let i=0;i<12;i++){ctx.save();ctx.rotate(i*TAU/12);spear(ctx,r*(.22+.65*t),0,10+10*fade,3,i%2?RED:GOLD);ctx.restore();}
   }else{
     circle(ctx,r*(.4+.6*t),GOLD,6);circle(ctx,r*(.35+.6*t),WHITE,1.5);
     for(let i=0;i<6;i++){ctx.save();ctx.rotate(i*TAU/6);spear(ctx,r*(.7+.3*t),0,8,2,GOLD);ctx.restore();}
   }
 }else{ctx.restore();return false;}
 ctx.restore();return true;
}
export function drawPantheonChargeAura(ctx:CanvasRenderingContext2D,x:number,y:number,angle:number,ratio:number,clock:number){
 ctx.save();ctx.translate(x,y);ctx.rotate(angle);const t=Math.max(0,Math.min(1,ratio));
 circle(ctx,25,GOLD,2,-Math.PI/2,-Math.PI/2+TAU*t);
 for(let i=0;i<3;i++)spear(ctx,-25-i*8,Math.sin(clock*7+i)*6,7+5*t,2,WHITE);
 ctx.restore();
}
export function drawPantheonLanding(ctx:CanvasRenderingContext2D,x:number,y:number,r:number,remaining:number=1,clock:number=0){
 if(!(r>0))return;const t=Math.max(0,Math.min(1,remaining));
 ctx.save();ctx.translate(x,y);ctx.fillStyle='rgba(213,92,62,.08)';ctx.beginPath();ctx.arc(0,0,r,0,TAU);ctx.fill();
 circle(ctx,r,GOLD,2);circle(ctx,r*Math.max(.1,t),WHITE,2);
 for(let i=0;i<6;i++){const a=i*TAU/6+clock*.45;ctx.save();ctx.rotate(a);spear(ctx,-r*.76,0,r*.15,4,GOLD);ctx.restore();}
 ctx.restore();
}
export function drawPantheonV2Zone(ctx:CanvasRenderingContext2D,z:SnapshotZone,clock:number):boolean{
 if(z.visual!=='pantheon_r')return false;
 const r=z.radius;if(r<=0)return true;const t=z.duration>0?Math.max(0,Math.min(1,z.remaining/z.duration)):0;ctx.save();ctx.translate(z.x,z.y);softDisc(ctx,0,0,r,RED,.18+.16*(1-t));softDisc(ctx,0,0,r*.55,GOLD,.22);for(let i=0;i<6;i++){const a=i*TAU/6+clock*.45;ctx.save();ctx.rotate(a);spear(ctx,-r*(.73-.36*(1-t)),0,r*.13,4,GOLD);ctx.restore();}ctx.restore();return true;
}
