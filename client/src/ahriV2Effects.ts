import type {SnapshotPlayer,SnapshotProjectile} from './protocol';
import type {ActiveVfx,InterpPos} from './renderer';
import {particle} from './skillFxParticle';
import {fxTheme} from './skillFxTheme';
const tau=Math.PI*2,blue='#79dfff',pale='#e5faff',rose='#ff9bbc',gold='#ffe3c2';
const clamp=(n:number)=>Math.max(0,Math.min(1,n));
function arc(ctx:CanvasRenderingContext2D,r:number,start=0,end=tau){ctx.beginPath();ctx.arc(0,0,r,start,end);}
function flame(ctx:CanvasRenderingContext2D,r:number,core:string){
  ctx.beginPath();ctx.moveTo(-r,0);ctx.quadraticCurveTo(-r*.35,-r*.95,0,-r*.7);ctx.quadraticCurveTo(r*.65,-r*.6,r,0);
  ctx.quadraticCurveTo(r*.65,r*.6,0,r*.75);ctx.quadraticCurveTo(-r*.35,r*.95,-r,0);ctx.closePath();
  ctx.fillStyle=core;ctx.fill();arc(ctx,r*.37);ctx.fillStyle=pale;ctx.fill();
}
export function drawAhriV2Projectile(ctx:CanvasRenderingContext2D,p:SnapshotProjectile):boolean{
  const v=p.visual??'',r=Math.max(.5,p.radius);if(!v.startsWith('ahri_'))return false;
  ctx.save();
  if(v==='ahri_e'){
    const shade=ctx.createLinearGradient(-r,0,r,0);shade.addColorStop(0,'#ec5c98');shade.addColorStop(1,'#ffc7df');
    ctx.fillStyle='rgba(255,117,174,.25)';ctx.fillRect(-r*2.4,-r*.2,r*1.7,r*.4);
    ctx.beginPath();ctx.moveTo(r*.95,0);ctx.bezierCurveTo(0,-r*.94,-r*.8,-r*.97,-r*.78,-r*.45);
    ctx.bezierCurveTo(-r*.76,-r*.14,-r*.32,0,-r*.1,0);ctx.bezierCurveTo(-r*.85,r*.13,-r*.97,r*.8,-r*.35,r*.91);
    ctx.quadraticCurveTo(r*.28,r*.73,r*.95,0);ctx.closePath();ctx.fillStyle=shade;ctx.fill();ctx.strokeStyle='#ffdbea';ctx.lineWidth=1.2;ctx.stroke();
  }else if(v==='ahri_w'||v==='ahri_r'){
    ctx.fillStyle='rgba(115,219,255,.28)';ctx.fillRect(-r*2.8,-r*.26,r*2.1,r*.52);flame(ctx,r,v==='ahri_w'?'#63caf3':'#9daaff');
  }else if(v==='ahri_q_out'||v==='ahri_q_return'){
    const returnLeg=v==='ahri_q_return',g=ctx.createRadialGradient(-r*.2,-r*.25,0,0,0,r);
    g.addColorStop(0,pale);g.addColorStop(.55,returnLeg?'#f4c4fc':'#72ddff');g.addColorStop(1,returnLeg?'#bb71df':'#367cce');
    ctx.fillStyle=returnLeg?'rgba(231,174,247,.34)':'rgba(107,214,255,.34)';ctx.fillRect(-r*2.5,-r*.35,r*1.8,r*.7);
    arc(ctx,r);ctx.fillStyle=g;ctx.fill();ctx.strokeStyle=returnLeg?'#ffe4ff':pale;ctx.lineWidth=1.3;ctx.stroke();
    ctx.rotate(returnLeg?-.4:.4);arc(ctx,r*.72,-2.2,1);ctx.strokeStyle=pale;ctx.stroke();
  }else{ctx.restore();return false;}
  ctx.restore();return true;
}
export function drawAhriV2Aura(ctx:CanvasRenderingContext2D,p:SnapshotPlayer,v:InterpPos,clock:number){
  if(p.championId!=='ahri')return;
  ctx.save();ctx.translate(v.x,v.y-17-v.z);
  if(p.skills.W.active){
    const n=Math.max(0,Math.min(3,p.skills.W.charges??0));
    for(let i=0;i<n;i++){
      const a=clock*3+i*tau/3;
      ctx.save();ctx.translate(Math.cos(a)*37,Math.sin(a)*25);ctx.rotate(a);flame(ctx,7,'#71dfff');ctx.restore();
    }
  }
  if(p.skills.R.active){
    const n=Math.max(0,Math.min(3,p.skills.R.charges??0)),r=p.radius+5;
    for(let i=0;i<n;i++){const a=clock*2+i*tau/3;ctx.strokeStyle=rose;ctx.lineWidth=2;arc(ctx,r,a,a+.72);ctx.stroke();}
  }
  ctx.restore();
}
export function drawAhriV2Burst(ctx:CanvasRenderingContext2D,v:ActiveVfx,t0:number):boolean{
  if(v.visual!=='ahri_r'&&v.visual!=='ahri_p'||v.kind!=='hero_area')return false;
  const r=v.radius,t=clamp(t0),fade=clamp((1-t)*1.8);if(r<=0)return true;
  ctx.save();ctx.translate(v.x,v.y);ctx.globalAlpha=fade;
  arc(ctx,r);ctx.strokeStyle=v.visual==='ahri_p'?'#c3ffe1':blue;ctx.lineWidth=1.4;ctx.stroke();ctx.clip();
  for(let i=0;i<3;i++){
    const a=i*tau/3+t*.4,d=r*(.15+.65*t);ctx.save();ctx.translate(Math.cos(a)*d,Math.sin(a)*d);ctx.rotate(a);
    flame(ctx,Math.min(8,r*.17),v.visual==='ahri_p'?'#a5e9c0':'#77ccf7');ctx.restore();
    ctx.strokeStyle=i%2?rose:blue;ctx.lineWidth=2;arc(ctx,d,a-.6,a+.5);ctx.stroke();
  }
  for(let i=0;i<8;i++){const a=i*tau/8;particle(ctx,fxTheme('ahri_r'),Math.cos(a)*r*t,Math.sin(a)*r*t,4,a);}
  ctx.restore();return true;
}
export function drawAhriV2LineAim(ctx:CanvasRenderingContext2D,len:number,half:number,returnLeg:boolean){
  if(len<=0||half<=0)return;ctx.save();ctx.beginPath();ctx.rect(0,-half,len,half*2);ctx.clip();
  ctx.strokeStyle=returnLeg?blue:rose;ctx.lineWidth=1.5;
  for(let x=18;x<len;x+=38){
    ctx.beginPath();ctx.moveTo(x-8,-half*.67);ctx.lineTo(x+2,0);ctx.lineTo(x-8,half*.67);ctx.stroke();
    if(returnLeg){ctx.strokeStyle='#dbb5ee';ctx.beginPath();ctx.moveTo(x+4,-half*.37);ctx.lineTo(x-4,0);ctx.lineTo(x+4,half*.37);ctx.stroke();ctx.strokeStyle=blue;}
  }
  ctx.restore();
}
export function drawAhriV2RushAim(ctx:CanvasRenderingContext2D,x:number,y:number,r:number){
  if(r<=0)return;ctx.save();ctx.translate(x,y);ctx.strokeStyle=rose;ctx.lineWidth=1.5;ctx.setLineDash([7,9]);arc(ctx,r);ctx.stroke();ctx.setLineDash([]);
  for(let i=0;i<3;i++){const a=i*tau/3;ctx.fillStyle=blue;ctx.fillRect(Math.cos(a)*r*.92-2,Math.sin(a)*r*.92-2,4,4);}
  ctx.restore();
}
