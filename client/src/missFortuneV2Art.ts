import {rapidFireDrop} from './rapidFireDropArt';
import {rapidFireMuzzle,RAPID_FIRE_TARGET_HEIGHT} from './rapidFireMuzzles';
import {softDisc} from './skillVisualField';
import type {SnapshotPlayer,SnapshotProjectile,SnapshotZone} from './protocol';
import type {ActiveVfx,InterpPos} from './renderer';
const brass='#f1b46c',white='#ffefc4',red='#c96a4d',tau=2*Math.PI;
type Point={x:number;y:number};
const frac=(n:number)=>n-Math.floor(n);
function spark(ctx:CanvasRenderingContext2D,x:number,y:number,r:number,color=white){ctx.fillStyle=color;ctx.beginPath();ctx.moveTo(x+r,y);ctx.lineTo(x,y-r*.65);ctx.lineTo(x-r,y);ctx.lineTo(x,y+r*.65);ctx.closePath();ctx.fill();}
export function drawMissFortuneV2Aura(ctx:CanvasRenderingContext2D,p:SnapshotPlayer,ip:InterpPos,clock:number){
 if(p.championId!=='missfortune'||!p.alive||(!p.skills.W.active&&!p.skills.R.active))return;
 ctx.save();ctx.translate(ip.x,ip.y-ip.z);
 if(p.skills.W.active){ctx.save();ctx.translate(0,-10);ctx.rotate(p.facing);for(let i=0;i<5;i++){const t=frac(clock*2+i/5),x=-14-t*35,y=Math.sin(i*2.3)*10;ctx.globalAlpha=.65*(1-t);spark(ctx,x,y,3,brass);}ctx.restore();}
 if(p.skills.R.active){
   const a=p.skills.R.aimAngle??p.facing,hand=Math.floor(clock*24)%2;
   const m=rapidFireMuzzle('missfortune',a,hand);
   ctx.translate(m.x,m.y);ctx.rotate(a);ctx.globalAlpha=.80+.18*Math.sin(clock*24)**2;
   rapidFireDrop(ctx,5,0,6,4.5,R_FIRE_OUTER,R_FIRE_INNER);
 }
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
 const r=z.radius;
 ctx.save();ctx.translate(z.x,z.y);softDisc(ctx,0,0,r,brass,.19);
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
const R_FIRE_OUTER='#ff4027',R_FIRE_INNER='#ffc34d';
export const MISS_FORTUNE_R_MAX_DROPS=24;
export function drawMissFortuneV2Burst(ctx:CanvasRenderingContext2D,v:ActiveVfx,t:number):boolean{
 if(v.visual!=='missfortune_r'||v.kind!=='hero_cone')return false;
 const r=v.radius,half=v.halfAngle??0;
 if(v.telegraph||!(r>0&&half>0))return true;
 const heading=v.angle??0,phase=Math.max(0,Math.min(1,t));
 const fade=.98*(1-Math.max(0,(phase-.8)/.2)*.65);
 // Every lane uses the authoritative center fan. The two guns provide
 // a cosmetic forward clearance only, never a different firing direction.
 // The authoritative damage cone and wave count stay unchanged.
 const guns=[rapidFireMuzzle('missfortune',heading,0),rapidFireMuzzle('missfortune',heading,1)];
 ctx.save();ctx.translate(v.x,v.y);
 for(let i=0;i<MISS_FORTUNE_R_MAX_DROPS;i++){
   const lane=i%12,hand=Math.floor(i/12),a=heading+(-1+2*(lane+.5+(hand?.22:-.22))/12)*half;
   const size=4.5+frac(i*.618)*1.55,delay=lane===0?0:.015+frac(i*.731)*.095;
   if(phase<delay)continue;
   // Vary flight pacing across lanes (not direction) so the rain never forms a rigid arc.
   const f=Math.pow(Math.min(1,(phase-delay)/(1-delay)),.55+frac(i*.381)*1.55),gun=guns[hand];
   const dx=Math.cos(a),dy=Math.sin(a),lead=Math.max(0,Math.min(r*.25,gun.x*dx+(gun.y+RAPID_FIRE_TARGET_HEIGHT)*dy));
   const traveled=f*(r-lead),distance=lead+traveled;
   ctx.save();ctx.translate(dx*distance,dy*distance-RAPID_FIRE_TARGET_HEIGHT);ctx.rotate(a);ctx.globalAlpha=fade*(hand?.85:1);
   rapidFireDrop(ctx,0,0,Math.min(size*1.9,Math.max(size*.5,traveled)),size,R_FIRE_OUTER,R_FIRE_INNER);
   ctx.restore();
 }
 ctx.restore();return true;
}
export function drawMissFortuneConeAim(ctx:CanvasRenderingContext2D,p:Point,angle:number,r:number,half:number){
 ctx.save();ctx.translate(p.x,p.y);ctx.rotate(angle);ctx.fillStyle='rgba(205,113,64,.13)';ctx.strokeStyle=brass;ctx.lineWidth=1.6;ctx.beginPath();ctx.moveTo(0,0);ctx.arc(0,0,r,-half,half);ctx.closePath();ctx.fill();ctx.stroke();
 ctx.strokeStyle=white;ctx.setLineDash([7,11]);ctx.beginPath();ctx.moveTo(0,0);ctx.lineTo(r,0);ctx.stroke();ctx.setLineDash([]);
 for(let i=0;i<5;i++){const a=-half+i*half/2;spark(ctx,Math.cos(a)*r,Math.sin(a)*r,4,white);}
 ctx.restore();
}
