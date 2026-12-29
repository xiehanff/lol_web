import type {ActiveVfx} from './renderer';
import type {SnapshotPlayer,SnapshotProjectile,SnapshotZone,SkillGeometry} from './protocol';
import type {SkillIndicatorFrame} from './skillIndicators';
import {direction,groundSpellPoint} from './aim';
import {vineBranches} from './vineAim';
const tau=Math.PI*2,leafDark='#395b3a',leaf='#98cd6c',bright='#e2ffb5',bark='#806044',root='#b5d581';
const clamp=(x:number)=>Math.max(0,Math.min(1,x));
function polygon(ctx:CanvasRenderingContext2D,pts:number[][],fill:string){
  ctx.beginPath();pts.forEach(([x,y],i)=>i?ctx.lineTo(x,y):ctx.moveTo(x,y));ctx.closePath();ctx.fillStyle=fill;ctx.fill();
}
function sprout(ctx:CanvasRenderingContext2D,x:number,y:number,s:number,a:number){
  ctx.save();ctx.translate(x,y);ctx.rotate(a);
  polygon(ctx,[[-s,0],[0,-s*.7],[s,0],[0,s*.65]],leafDark);
  polygon(ctx,[[-s*.8,0],[0,-s*.55],[s*.75,0]],leaf);
  ctx.strokeStyle=bright;ctx.lineWidth=.8;ctx.beginPath();ctx.moveTo(-s*.7,0);ctx.lineTo(s*.7,0);ctx.stroke();ctx.restore();
}
function arc(ctx:CanvasRenderingContext2D,r:number){if(r>0){ctx.beginPath();ctx.arc(0,0,r,0,tau);ctx.stroke();}}
function roots(ctx:CanvasRenderingContext2D,r:number,n:number,t:number){
  for(let i=0;i<n;i++){
    const a=(i+.5)*tau/n,len=r*(.18+.8*t),bend=(i%2?1:-1)*.14;
    ctx.strokeStyle=bark;ctx.lineWidth=4;ctx.beginPath();ctx.moveTo(Math.cos(a)*len*.12,Math.sin(a)*len*.12);
    ctx.lineTo(Math.cos(a+bend)*len*.45,Math.sin(a+bend)*len*.45);ctx.lineTo(Math.cos(a)*len,Math.sin(a)*len);ctx.stroke();
    ctx.strokeStyle=leaf;ctx.lineWidth=1.2;ctx.stroke();
    sprout(ctx,Math.cos(a)*len*.82,Math.sin(a)*len*.82,4,a);
  }
}
export function drawMaokaiV2Burst(ctx:CanvasRenderingContext2D,v:ActiveVfx,progress:number):boolean{
  if(!['maokai_q','maokai_w','maokai_e'].includes(v.visual??'')||v.radius<=0)return false;
  const t=clamp(progress),fade=1-t,r=v.radius;
  ctx.save();ctx.translate(v.x,v.y);
  if(v.kind==='hero_line'&&v.visual==='maokai_q'){
    const dx=(v.x2??v.x)-v.x,dy=(v.y2??v.y)-v.y,len=Math.hypot(dx,dy);
    if(len>0){
      ctx.rotate(Math.atan2(dy,dx));ctx.fillStyle='rgba(130,194,100,.12)';ctx.fillRect(0,-r,len,r*2);ctx.strokeStyle=bright;ctx.lineWidth=1.3;ctx.strokeRect(0,-r,len,r*2);
      ctx.beginPath();ctx.rect(0,-r,len,r*2);ctx.clip();
      for(let i=0;i<8;i++){const x=len*(i/8+t*.18);ctx.globalAlpha=fade*.8;ctx.strokeStyle=bark;ctx.lineWidth=4;ctx.beginPath();ctx.moveTo(x,-r*.65);ctx.lineTo(x+12,0);ctx.lineTo(x,r*.65);ctx.stroke();sprout(ctx,x+8,0,Math.min(7,r*.4),0);}
    }
  }else{
    ctx.beginPath();ctx.arc(0,0,r,0,tau);ctx.fillStyle='rgba(135,188,89,.10)';ctx.fill();ctx.strokeStyle=root;ctx.lineWidth=1.5;ctx.stroke();ctx.clip();
    ctx.globalAlpha=fade*.8;ctx.strokeStyle=bright;ctx.lineWidth=2;arc(ctx,r*(.1+.84*t));
    roots(ctx,r,v.visual==='maokai_e'?12:8,t);
    if(v.visual==='maokai_w'){ctx.strokeStyle=leaf;ctx.lineWidth=4;arc(ctx,r*.72);ctx.lineWidth=1;ctx.strokeStyle=bright;arc(ctx,r*.78);}
  }
  ctx.restore();return true;
}
function sapling(ctx:CanvasRenderingContext2D,r:number){
  polygon(ctx,[[-r*.8,-r*.4],[0,-r*.7],[r*.86,-r*.3],[r*.65,r*.7],[-r*.6,r*.7]],'#5c4831');
  polygon(ctx,[[-r*.66,-r*.31],[0,-r*.56],[r*.65,-r*.22],[r*.45,r*.57],[-r*.5,r*.53]],'#a57c4c');
  ctx.fillStyle=bright;ctx.fillRect(-r*.42,-r*.16,r*.25,r*.21);ctx.fillRect(r*.17,-r*.16,r*.25,r*.21);
  sprout(ctx,0,-r*.61,r*.5,-.9);sprout(ctx,0,-r*.58,r*.47,.85);
}
export function drawMaokaiV2Projectile(ctx:CanvasRenderingContext2D,p:SnapshotProjectile):boolean{
  if(p.visual!=='maokai_r'&&p.visual!=='maokai_e_flight')return false;
  const r=p.radius;ctx.save();
  if(p.visual==='maokai_e_flight'){sapling(ctx,r);for(let i=0;i<3;i++){ctx.globalAlpha=.5-i*.12;sprout(ctx,-r*(1+i*.6),Math.sin(i)*r*.35,r*.25,i);} }
  else{
    // Each moving branch is an interlaced root bundle, not an aim arrow.
    // Keep the transverse silhouette inside the authoritative branch radius.
    const phase=Math.sin((Math.abs(p.x)+Math.abs(p.y))*.027);
    ctx.lineCap='round';ctx.lineJoin='round';
    for(let i=0;i<3;i++){
      const y=(i-1)*r*.52,wave=(i%2?-1:1)*r*(.24+.08*phase);
      ctx.beginPath();ctx.moveTo(-r*1.48,y*.66);
      ctx.bezierCurveTo(-r*.8,y+wave,-r*.35,-y*.52-wave,r*.28,y*.64);
      ctx.quadraticCurveTo(r*.62,y*.8,r*.91,y*.24);
      ctx.strokeStyle='#35492d';ctx.lineWidth=r*.30;ctx.stroke();
      ctx.strokeStyle=bark;ctx.lineWidth=r*.20;ctx.stroke();ctx.strokeStyle=root;ctx.lineWidth=Math.max(1,r*.06);ctx.stroke();
      sprout(ctx,-r*.60,y*.65,r*.25,i%2?.7:-.7);
      sprout(ctx,r*.31,y*.58,r*.22,i%2?-.5:.5);
    }
    for(let i=-1;i<=1;i++)sprout(ctx,r*.80,i*r*.26,r*.20,i*.48);
  }
  ctx.restore();return true;
}
export function drawMaokaiV2Zone(ctx:CanvasRenderingContext2D,z:SnapshotZone,clock:number):boolean{
  if(z.visual!=='maokai_e_trap'&&z.visual!=='maokai_e_bush')return false;
  const r=z.radius;if(r<=0)return true;
  ctx.save();ctx.translate(z.x,z.y);ctx.strokeStyle=root;ctx.fillStyle='rgba(120,184,81,.11)';ctx.beginPath();ctx.arc(0,0,r,0,tau);ctx.fill();ctx.stroke();
  const ratio=z.duration>0?clamp(z.remaining/z.duration):0;
  ctx.lineWidth=3;ctx.beginPath();ctx.arc(0,0,r,-Math.PI/2,-Math.PI/2+tau*ratio);ctx.stroke();
  sapling(ctx,Math.min(r*.36,15));
  if(z.visual==='maokai_e_bush')for(let i=0;i<5;i++){const a=i*tau/5+clock*.25;sprout(ctx,Math.cos(a)*r*.6,Math.sin(a)*r*.6,4,a);}
  ctx.restore();return true;
}
export function drawMaokaiV2Aura(ctx:CanvasRenderingContext2D,p:SnapshotPlayer,ip:{x:number;y:number;z:number},clock:number){
  if(p.championId!=='maokai'||!p.alive)return;
  ctx.save();ctx.translate(ip.x,ip.y-ip.z);
  if(p.skills.passiveActive){ctx.globalAlpha=.62;ctx.strokeStyle=leaf;ctx.lineWidth=2;ctx.beginPath();ctx.ellipse(0,2,25,12,0,0,tau);ctx.stroke();
    for(let i=0;i<4;i++){const a=i*tau/4+clock*.7;sprout(ctx,Math.cos(a)*25,Math.sin(a)*12,3.5,a);}}
  if(p.untargetable&&p.dashKind==='hero_dash'){ctx.globalAlpha=.7;ctx.strokeStyle=root;ctx.lineWidth=3;roots(ctx,27,6,.82);}
  ctx.restore();
}
export function drawMaokaiV2Aim(ctx:CanvasRenderingContext2D,owner:SkillIndicatorFrame,me:SnapshotPlayer,skill:string,g:SkillGeometry):boolean{
  if(me.championId!=='maokai'||!['Q','E','R'].includes(skill))return false;
  const aimPoint=owner.mouseInCanvas?owner.cursor:{x:me.x+Math.cos(me.facing)*g.range,y:me.y+Math.sin(me.facing)*g.range};
  const d=direction(me,aimPoint,me.facing);
  ctx.save();ctx.strokeStyle=root;ctx.lineWidth=1.5;
  if(skill==='R'){
    // Existing authoritative full-bridge lane snap and collision clipping.
    ctx.beginPath();ctx.rect(owner.map.bridgeLeft,owner.map.bridgeTop,owner.map.bridgeRight-owner.map.bridgeLeft,owner.map.bridgeBottom-owner.map.bridgeTop);ctx.clip();
    for(const b of vineBranches(owner.map,me,d,g)){
      ctx.save();ctx.translate(b.x,b.y);ctx.rotate(Math.atan2(b.dy,b.dx));ctx.fillStyle='rgba(129,205,113,.10)';ctx.fillRect(0,-b.radius,b.length,b.radius*2);ctx.strokeRect(0,-b.radius,b.length,b.radius*2);
      ctx.strokeStyle=bright;for(let x=24;x<b.length-10;x+=68){ctx.beginPath();ctx.moveTo(x-7,-6);ctx.lineTo(x,0);ctx.lineTo(x-7,6);ctx.stroke();}ctx.restore();
    }
  }else if(skill==='Q'){
    ctx.translate(me.x,me.y);ctx.rotate(Math.atan2(d.dy,d.dx));
    ctx.fillStyle='rgba(129,205,113,.11)';const r=g.corridorRadius??8;ctx.fillRect(0,-r,g.range,r*2);ctx.strokeRect(0,-r,g.range,r*2);
    for(let x=20;x<g.range;x+=35){ctx.beginPath();ctx.moveTo(x-4,-r*.5);ctx.lineTo(x+3,0);ctx.lineTo(x-4,r*.5);ctx.stroke();}
    if(g.closeRadius)arc(ctx,g.closeRadius);
  }else{
    ctx.translate(me.x,me.y);arc(ctx,g.range);
    const landing=groundSpellPoint(owner.map,me,aimPoint,g.range);ctx.translate(landing.x-me.x,landing.y-me.y);
    ctx.fillStyle='rgba(135,199,90,.12)';const r=g.radius??0;ctx.beginPath();ctx.arc(0,0,r,0,tau);ctx.fill();ctx.stroke();
    if(g.innerRadius)arc(ctx,g.innerRadius);sprout(ctx,0,0,7,0);
  }
  ctx.restore();return true;
}
