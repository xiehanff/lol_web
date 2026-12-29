import type {SnapshotPlayer,SnapshotProjectile} from './protocol';
import type {ActiveVfx,InterpPos} from './renderer';
const gold='#f5d395',white='#fff8db',bronze='#ad8450',tau=Math.PI*2;
type Point={x:number;y:number};
function spark(ctx:CanvasRenderingContext2D,x:number,y:number,r:number,color=white){
 ctx.fillStyle=color;ctx.beginPath();ctx.moveTo(x+r,y);ctx.lineTo(x,y-r);ctx.lineTo(x-r,y);ctx.lineTo(x,y+r);ctx.closePath();ctx.fill();
 ctx.fillRect(x-1,y-r*1.45,2,r*2.9);
}
export function drawLucianV2Aura(ctx:CanvasRenderingContext2D,p:SnapshotPlayer,ip:InterpPos,clock:number){
 if(p.championId!=='lucian'||!p.alive||(!p.skills.passiveActive&&!p.skills.W.active&&!p.skills.R.active))return;
 ctx.save();ctx.translate(ip.x,ip.y-30-ip.z);ctx.rotate(p.skills.R.active?p.skills.R.aimAngle??p.facing:p.facing);
 if(p.skills.passiveActive){for(const y of [-13,13]){ctx.globalAlpha=.7+.22*Math.sin(clock*8);spark(ctx,22,y,5,gold);spark(ctx,22,y,2.2);}}
 if(p.skills.R.active){
   for(const y of [-11,11]){ctx.globalAlpha=.7+.3*Math.sin(clock*24+y);spark(ctx,30,y,6,gold);ctx.strokeStyle=white;ctx.lineWidth=2;ctx.beginPath();ctx.moveTo(24,y);ctx.lineTo(42+5*Math.sin(clock*18+y),y);ctx.stroke();}
 }
 if(p.skills.W.active){ctx.globalAlpha=.5;for(let i=0;i<3;i++){const t=(clock*2+i*.31)%1;spark(ctx,-18-t*28,-9+i*9,2.5*(1-t)+1,gold);}}
 ctx.restore();
}
export function drawLucianV2Projectile(ctx:CanvasRenderingContext2D,p:SnapshotProjectile,clock:number):boolean{
 const v=p.visual??'';if(!v.startsWith('lucian_'))return false;
 const r=Math.max(2,p.radius),special=v==='lucian_r',len=r*(special?3.7:2.7);
 if(v==='lucian_w'){
   ctx.strokeStyle='rgba(245,211,149,.56)';ctx.lineWidth=r*.65;ctx.beginPath();ctx.moveTo(-len,0);ctx.lineTo(0,0);ctx.stroke();
   ctx.fillStyle=bronze;ctx.beginPath();ctx.moveTo(r,0);ctx.lineTo(0,-r);ctx.lineTo(-r,0);ctx.lineTo(0,r);ctx.closePath();ctx.fill();spark(ctx,0,0,r*.86);
 }else{
   // Full authoritative radius at the bolt head remains visible, then narrows into a decorative wake.
   ctx.fillStyle='rgba(245,211,149,.36)';ctx.beginPath();ctx.moveTo(-len,-r*.32);ctx.lineTo(-r,-r);ctx.lineTo(0,-r);ctx.arc(0,0,r,-Math.PI/2,Math.PI/2);ctx.lineTo(-r,r);ctx.lineTo(-len,r*.32);ctx.closePath();ctx.fill();
   ctx.strokeStyle=gold;ctx.lineWidth=r*.82;ctx.beginPath();ctx.moveTo(-len*.75,0);ctx.lineTo(r*.2,0);ctx.stroke();
   ctx.fillStyle=white;ctx.beginPath();ctx.arc(0,0,r*.76,0,tau);ctx.fill();ctx.fillRect(-len*.7,-r*.17,len*.7,r*.34);
 }
 for(let i=0;i<3;i++){const t=(clock*5+i*.33)%1;ctx.globalAlpha=(1-t)*.7;spark(ctx,-r*(1+t*3),Math.sin(i*2.3)*r*.6,Math.max(.7,r*.18),gold);}ctx.globalAlpha=1;return true;
}
export function drawLucianV2Burst(ctx:CanvasRenderingContext2D,v:ActiveVfx,t:number):boolean{
 if(v.visual!=='lucian_q'&&v.visual!=='lucian_w')return false;
 if(v.visual==='lucian_q'&&v.kind!=='hero_line'||v.visual==='lucian_w'&&v.kind!=='hero_area')return false;
 const r=v.radius;ctx.save();ctx.translate(v.x,v.y);ctx.globalAlpha=1-t;
 if(v.visual==='lucian_q'){
   const dx=(v.x2??v.x)-v.x,dy=(v.y2??v.y)-v.y,l=Math.hypot(dx,dy);ctx.rotate(Math.atan2(dy,dx));
   ctx.strokeStyle=gold;ctx.lineWidth=r*1.8;ctx.beginPath();ctx.moveTo(0,0);ctx.lineTo(l,0);ctx.stroke();ctx.strokeStyle=white;ctx.lineWidth=Math.max(1,r*.55);ctx.stroke();
   for(let i=0;i<8;i++){const x=l*(i+.5)/8;for(const y of [-r*.5,r*.5])spark(ctx,x,y,3*(1-t)+1,gold);}
 }else{
   ctx.strokeStyle=gold;ctx.lineWidth=2;ctx.beginPath();ctx.arc(0,0,r,0,tau);ctx.stroke();
   for(let i=0;i<8;i++){const a=i*tau/8,dist=r*(.3+.65*t);spark(ctx,Math.cos(a)*dist,Math.sin(a)*dist,2+4*(1-t),gold);}
   ctx.rotate(t*.3);spark(ctx,0,0,r*.52*(1-t)+3,white);
 }ctx.restore();return true;
}
export function drawLucianV2Aim(ctx:CanvasRenderingContext2D,p:Point,angle:number,len:number,half:number,requested?:number){
 ctx.save();ctx.translate(p.x,p.y);ctx.rotate(angle);ctx.fillStyle='rgba(216,182,113,.12)';ctx.fillRect(0,-half,len,half*2);
 ctx.strokeStyle=gold;ctx.lineWidth=1.7;ctx.strokeRect(0,-half,len,half*2);
 for(let x=16;x<len;x+=24){ctx.beginPath();ctx.moveTo(x-7,-4);ctx.lineTo(x,0);ctx.lineTo(x-7,4);ctx.stroke();}
 if(requested!==undefined&&len<requested-.5){ctx.strokeStyle='#ffd088';ctx.beginPath();ctx.moveTo(len,-half-4);ctx.lineTo(len,half+4);ctx.stroke();}
 ctx.restore();
}
