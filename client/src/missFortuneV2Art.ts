import type {SnapshotPlayer,SnapshotProjectile,SnapshotZone} from './protocol';
import type {ActiveVfx,InterpPos} from './renderer';
const brass='#f1b46c',white='#ffefc4',red='#c96a4d',tau=2*Math.PI;
type Point={x:number;y:number};
const frac=(n:number)=>n-Math.floor(n);
function spark(ctx:CanvasRenderingContext2D,x:number,y:number,r:number,color=white){ctx.fillStyle=color;ctx.beginPath();ctx.moveTo(x+r,y);ctx.lineTo(x,y-r*.65);ctx.lineTo(x-r,y);ctx.lineTo(x,y+r*.65);ctx.closePath();ctx.fill();}
export function drawMissFortuneV2Aura(ctx:CanvasRenderingContext2D,p:SnapshotPlayer,ip:InterpPos,clock:number){
 if(p.championId!=='missfortune'||!p.alive||(!p.skills.W.active&&!p.skills.R.active))return;
 ctx.save();ctx.translate(ip.x,ip.y-10-ip.z);ctx.rotate(p.skills.R.active?p.skills.R.aimAngle??p.facing:p.facing);
 if(p.skills.W.active){for(let i=0;i<5;i++){const t=frac(clock*2+i/5),x=-14-t*35,y=Math.sin(i*2.3)*10;ctx.globalAlpha=.65*(1-t);spark(ctx,x,y,3,brass);}}
 if(p.skills.R.active)for(const y of [-13,13]){ctx.globalAlpha=.68+.3*Math.sin(clock*24+y);spark(ctx,29,y,7,brass);spark(ctx,29,y,3,white);}
 ctx.restore();
}
export function drawMissFortuneV2Projectile(ctx:CanvasRenderingContext2D,p:SnapshotProjectile,clock:number):boolean{
 const v=p.visual??'';if(!v.startsWith('missfortune_'))return false;
 const r=Math.max(1,p.radius),l=r*2.6,bounce=v.endsWith('_bounce');
 ctx.strokeStyle='rgba(242,177,106,.45)';ctx.lineWidth=r*.52;ctx.beginPath();ctx.moveTo(-l*1.7,0);ctx.lineTo(0,0);ctx.stroke();
 ctx.fillStyle=red;ctx.fillRect(-l,-r*.5,l*1.25,r);ctx.fillStyle=brass;ctx.fillRect(-l*.9,-r*.36,l*1.2,r*.72);
 spark(ctx,r*.55,0,r*.9,white);
 if(bounce){ctx.strokeStyle=white;ctx.lineWidth=1.5;ctx.beginPath();ctx.arc(0,0,r,0,tau);ctx.stroke();}
 for(let i=0;i<3;i++){const t=frac(clock*4+i*.33);ctx.globalAlpha=(1-t)*.76;spark(ctx,-r*(1+t*3),Math.sin(i*2.4)*r*.5,r*.22,brass);}
 ctx.globalAlpha=1;return true;
}
export function drawMissFortuneRain(ctx:CanvasRenderingContext2D,z:SnapshotZone,clock:number):boolean{
 if(z.visual!=='missfortune_e')return false;
 const r=z.radius,t=z.duration>0?Math.max(0,Math.min(1,z.remaining/z.duration)):0;
 ctx.save();ctx.translate(z.x,z.y);ctx.fillStyle='rgba(157,80,46,.17)';ctx.beginPath();ctx.arc(0,0,r,0,tau);ctx.fill();ctx.strokeStyle=brass;ctx.lineWidth=2;ctx.stroke();ctx.lineWidth=3;ctx.beginPath();ctx.arc(0,0,r,-Math.PI/2,-Math.PI/2+tau*t);ctx.stroke();
 // All rain visuals clipped to confirmed zone. Independent moving trajectories and short impact flashes.
 ctx.beginPath();ctx.arc(0,0,r,0,tau);ctx.clip();
 for(let i=0;i<15;i++){
   const a=i*2.39996,d=r*Math.sqrt(frac(i*.481+0.1))*.94,x=Math.cos(a)*d,y=Math.sin(a)*d,phase=frac(clock*2.9+i*.373);
   ctx.globalAlpha=.9*Math.min(1,phase*4);ctx.strokeStyle=brass;ctx.lineWidth=2;
   ctx.beginPath();ctx.moveTo(x-16*(1-phase),y-40*(1-phase));ctx.lineTo(x-9*(1-phase),y-22*(1-phase));ctx.stroke();
   if(phase>.76){ctx.globalAlpha=(1-phase)*3.8;spark(ctx,x,y,4,white);}
 }
 ctx.restore();return true;
}
export function drawMissFortuneV2Burst(ctx:CanvasRenderingContext2D,v:ActiveVfx,t:number):boolean{
 if(v.visual!=='missfortune_r'||v.kind!=='hero_cone')return false;
 const r=v.radius,half=v.halfAngle??0;
 ctx.save();ctx.translate(v.x,v.y);ctx.rotate(v.angle??0);ctx.globalAlpha=(1-t)*.69;
 // Exact server cone radius and half-angle, not speculative hit locations.
 ctx.beginPath();ctx.moveTo(0,0);ctx.arc(0,0,r,-half,half);ctx.closePath();ctx.clip();
 for(let i=0;i<11;i++){
   const a=-half+i*half*2/10,dist=r*Math.min(.99,.12+t*.9+frac(i*.381)*.16),x=Math.cos(a)*dist,y=Math.sin(a)*dist;
   ctx.strokeStyle=i%3===0?white:brass;ctx.lineWidth=i%3===0?2:3;ctx.beginPath();ctx.moveTo(Math.cos(a)*Math.max(0,dist-22),Math.sin(a)*Math.max(0,dist-22));ctx.lineTo(x,y);ctx.stroke();spark(ctx,x,y,2.3,white);
 }
 ctx.restore();return true;
}
export function drawMissFortuneConeAim(ctx:CanvasRenderingContext2D,p:Point,angle:number,r:number,half:number){
 ctx.save();ctx.translate(p.x,p.y);ctx.rotate(angle);ctx.fillStyle='rgba(205,113,64,.13)';ctx.strokeStyle=brass;ctx.lineWidth=1.6;ctx.beginPath();ctx.moveTo(0,0);ctx.arc(0,0,r,-half,half);ctx.closePath();ctx.fill();ctx.stroke();
 ctx.strokeStyle=white;ctx.setLineDash([7,11]);ctx.beginPath();ctx.moveTo(0,0);ctx.lineTo(r,0);ctx.stroke();ctx.setLineDash([]);
 for(let i=0;i<5;i++){const a=-half+i*half/2;spark(ctx,Math.cos(a)*r,Math.sin(a)*r,4,white);}
 ctx.restore();
}
