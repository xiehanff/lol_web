import {softDisc} from './skillVisualField';
import type {ActiveVfx} from './renderer';
import type {SnapshotPlayer,SkillGeometry} from './protocol';
import type {SkillIndicatorFrame} from './skillIndicators';
import {direction} from './aim';
const tau=Math.PI*2,cyan='#8dfbff',gold='#ffc96c',dark='#386e85',white='#efffff';
const kinds=new Set(['blitzcrank_p','blitzcrank_w','blitzcrank_e','blitzcrank_r']);
const clamp=(n:number)=>Math.max(0,Math.min(1,n));
function ring(ctx:CanvasRenderingContext2D,r:number,start=0,end=tau){
  if(r<=0)return;ctx.beginPath();ctx.arc(0,0,r,start,end);ctx.stroke();
}
function bolt(ctx:CanvasRenderingContext2D,a:number,r:number,seed:number){
  ctx.beginPath();ctx.moveTo(Math.cos(a)*r*.16,Math.sin(a)*r*.16);
  for(let i=1;i<=4;i++){const angle=a+Math.sin(seed+i*6.1)*.15,len=r*(.16+.21*i);ctx.lineTo(Math.cos(angle)*len,Math.sin(angle)*len);}
  ctx.stroke();
}
export function drawBlitzV2Burst(ctx:CanvasRenderingContext2D,v:ActiveVfx,progress:number):boolean{
  if(!kinds.has(v.visual??'')||v.radius<=0)return false;
  const t=clamp(progress),fade=1-t,r=v.radius,steam=v.visual==='blitzcrank_w',barrier=v.visual==='blitzcrank_p';
  ctx.save();ctx.translate(v.x,v.y);
  softDisc(ctx,0,0,r,steam?gold:cyan,fade*.22);ctx.beginPath();ctx.arc(0,0,r,0,tau);ctx.clip();
  ctx.globalAlpha=fade*.11;ctx.fillStyle=steam?gold:cyan;ctx.fill();
  ctx.globalAlpha=fade;ctx.strokeStyle=steam?gold:cyan;ctx.lineWidth=3;
  ring(ctx,r*(.1+.85*t));ctx.lineWidth=1.5;ctx.strokeStyle=white;ring(ctx,r*(.08+.67*t));
  const n=v.visual==='blitzcrank_r'?13:6;
  for(let i=0;i<n;i++){
    const angle=i*tau/n,dist=r*(.18+.78*t);
    ctx.globalAlpha=fade*.85;
    if(steam){ctx.fillStyle='#d4f1fa';ctx.fillRect(Math.cos(angle)*dist-3,Math.sin(angle)*dist-3,6,6);}
    else if(barrier){ctx.strokeStyle=cyan;ctx.lineWidth=2;ring(ctx,dist,angle-.1,angle+.1);}
    else{ctx.strokeStyle=i%2?cyan:white;ctx.lineWidth=i%2?2:1.4;bolt(ctx,angle,dist,i*1.5+Math.floor(t*9));}
  }
  ctx.restore();return true;
}
export function drawBlitzV2Hook(ctx:CanvasRenderingContext2D,r:number,clock:number){
  // Brass rocket fist with articulated fingers; radius is the authoritative hook hull.
  ctx.save();
  for(let i=1;i<=4;i++){ctx.globalAlpha=.6*(1-i/5);ctx.fillStyle=i%2?cyan:gold;ctx.fillRect(-r*(.8+i*.48),Math.sin(clock*16+i)*r*.45,Math.max(2,r*.19),2);}
  ctx.globalAlpha=1;ctx.fillStyle='#3c2b20';ctx.fillRect(-r*.76,-r*.8,r*1.28,r*1.6);
  ctx.fillStyle='#a76b26';ctx.fillRect(-r*.64,-r*.68,r*1.12,r*1.36);
  ctx.fillStyle=gold;ctx.fillRect(-r*.52,-r*.60,r*.62,r*.31);ctx.fillRect(-r*.75,-r*.36,r*.4,r*.72);
  for(let i=-1;i<=1;i++){const y=i*r*.51;ctx.fillStyle='#70451e';ctx.fillRect(r*.05,y-r*.18,r*.78,r*.36);ctx.fillStyle='#efc06e';ctx.fillRect(r*.16,y-r*.14,r*.55,r*.22);}
  ctx.fillStyle=cyan;ctx.fillRect(-r*.7,-r*.09,r*.25,r*.18);ctx.restore();
}
export function drawBlitzV2Aura(ctx:CanvasRenderingContext2D,p:SnapshotPlayer,ip:{x:number;y:number;z:number},clock:number){
  if(p.championId!=='blitzcrank'||!p.alive)return;
  ctx.save();ctx.translate(ip.x,ip.y-ip.z);
  if(p.skills.W.active){
    // Steam exhaust follows current movement state, not predicted motion.
    for(let i=0;i<5;i++){const q=(clock*2+i/5)%1;ctx.fillStyle='#d2e8eb';ctx.globalAlpha=.52*(1-q);ctx.fillRect(Math.sin(i)*13-Math.cos(p.facing)*q*20,-47-q*20,4+q*5,4+q*5);}
    ctx.globalAlpha=.65;ctx.strokeStyle=gold;ctx.setLineDash([6,7]);ctx.lineWidth=2;ctx.beginPath();ctx.ellipse(0,0,30,13,0,0,tau);ctx.stroke();ctx.setLineDash([]);
  }
  if(p.skills.E.active||p.blitzEAttack){
    ctx.save();ctx.translate(Math.cos(p.facing)*16,-28+Math.sin(p.facing)*7);ctx.strokeStyle=cyan;ctx.globalAlpha=.88;ctx.lineWidth=2;
    for(let i=0;i<4;i++)bolt(ctx,i*tau/4+clock,14,i+Math.floor(clock*12));ctx.restore();
  }
  if(p.skills.passiveActive){
    ctx.globalAlpha=.75;ctx.strokeStyle=cyan;ctx.lineWidth=2.5;ctx.beginPath();ctx.ellipse(0,-28,37,38,0,0,tau);ctx.stroke();
    for(let i=0;i<6;i++){ctx.fillStyle=white;const a=i*tau/6+clock;ctx.fillRect(Math.cos(a)*37-2,-28+Math.sin(a)*38-2,4,4);}
  }
  ctx.restore();
}
export function drawBlitzV2Aim(ctx:CanvasRenderingContext2D,owner:SkillIndicatorFrame,me:SnapshotPlayer,skill:string,g:SkillGeometry):boolean{
  if(me.championId!=='blitzcrank'||!['Q','E','R'].includes(skill))return false;
  const aim=direction(me,owner.mouseInCanvas?owner.cursor:{x:me.x+Math.cos(me.facing)*100,y:me.y+Math.sin(me.facing)*100},me.facing);
  ctx.save();ctx.translate(me.x,me.y);ctx.strokeStyle=cyan;ctx.lineWidth=1.7;
  if(skill==='Q'){
    const half=g.corridorRadius??8,len=g.range;ctx.rotate(Math.atan2(aim.dy,aim.dx));
    ctx.fillStyle='rgba(100,223,251,.10)';ctx.fillRect(0,-half,len,half*2);ctx.strokeRect(0,-half,len,half*2);
    ctx.setLineDash([7,8]);ctx.strokeStyle=gold;ctx.beginPath();ctx.moveTo(0,0);ctx.lineTo(len,0);ctx.stroke();ctx.setLineDash([]);
    for(let x=24;x<len-10;x+=40){ctx.strokeStyle='rgba(230,249,255,.68)';ctx.beginPath();ctx.moveTo(x-6,-6);ctx.lineTo(x,0);ctx.lineTo(x-6,6);ctx.stroke();}
    ctx.strokeStyle=white;ctx.beginPath();ctx.moveTo(len-8,-half*.8);ctx.lineTo(len,-half*.8);ctx.lineTo(len,half*.8);ctx.lineTo(len-8,half*.8);ctx.stroke();
  }else{
    const r=skill==='E'?me.stats.range+(me.skills.E.active?0:g.bonusRange??0):g.range;
    ctx.fillStyle='rgba(100,223,251,.08)';ctx.beginPath();ctx.arc(0,0,r,0,tau);ctx.fill();ctx.stroke();ctx.lineWidth=3;
    for(let i=0;i<8;i++){const a=i*tau/8;ring(ctx,r,a-.065,a+.065);}
    ctx.strokeStyle=gold;ctx.lineWidth=1.1;
    if(skill==='R')for(let i=0;i<6;i++)bolt(ctx,i*tau/6,r*.82,i);
  }
  ctx.restore();return true;
}
