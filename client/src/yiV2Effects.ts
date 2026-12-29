import type {ActiveVfx,InterpPos} from './renderer';
import type {SnapshotPlayer} from './protocol';
import {particle} from './skillFxParticle';
import {fxTheme} from './skillFxTheme';
const tau=Math.PI*2,green='#a5f3a0',light='#f0ffd6',gold='#e5bd60';
const clamp=(v:number)=>Math.max(0,Math.min(1,v));
function arc(ctx:CanvasRenderingContext2D,r:number,start=0,end=tau){ctx.beginPath();ctx.arc(0,0,r,start,end);}

export function drawYiV2Strike(ctx:CanvasRenderingContext2D,v:ActiveVfx,t0:number):boolean{
  if(!['masteryi_q','masteryi_e','masteryi_p'].includes(v.visual??''))return false;
  const r=v.radius,t=clamp(t0),fade=clamp((1-t)*1.8);if(r<=0)return true;
  ctx.save();ctx.translate(v.x,v.y);ctx.globalAlpha=fade;
  if(v.visual==='masteryi_q'&&v.kind==='hero_line'){
    const dx=(v.x2??v.x)-v.x,dy=(v.y2??v.y)-v.y,len=Math.hypot(dx,dy);
    ctx.rotate(Math.atan2(dy,dx));
    const grad=ctx.createLinearGradient(0,0,len,0);grad.addColorStop(0,'rgba(149,241,103,0)');grad.addColorStop(.45,green);grad.addColorStop(1,light);
    ctx.strokeStyle=grad;ctx.lineWidth=Math.max(3,r*.31);
    ctx.beginPath();ctx.moveTo(0,0);ctx.quadraticCurveTo(len*.54,-r*.82,len,0);ctx.stroke();
    ctx.strokeStyle=light;ctx.lineWidth=1.4;ctx.stroke();
    ctx.strokeStyle=gold;ctx.beginPath();ctx.moveTo(len*.12,r*.45);ctx.lineTo(len*.8,-r*.35);ctx.stroke();
    for(let i=0;i<5;i++)particle(ctx,fxTheme('masteryi_q'),len*i/4,r*.55*Math.sin(i*2),4,0);
  }else if(v.kind==='hero_area'){
    arc(ctx,r);ctx.clip();ctx.rotate(t*.5);
    const n=v.visual==='masteryi_p'?2:1;
    for(let i=0;i<n;i++){
      ctx.rotate(i*Math.PI);ctx.strokeStyle=v.visual==='masteryi_p'?gold:green;
      ctx.lineWidth=Math.max(2,r*.27);arc(ctx,r*.66,-1.4,.9);ctx.stroke();
      ctx.strokeStyle=light;ctx.lineWidth=1;arc(ctx,r*.66,-1.35,.85);ctx.stroke();
    }
    for(let i=0;i<6;i++){const a=i*tau/6,d=r*(.25+.65*t);particle(ctx,fxTheme('masteryi_e'),Math.cos(a)*d,Math.sin(a)*d,3,a);}
  }else{ctx.restore();return false;}
  ctx.restore();return true;
}
/** Exact target bracket and no artificial extra range. */
export function drawYiV2Target(ctx:CanvasRenderingContext2D,x:number,y:number,r:number,valid:boolean){
  if(r<=0)return;
  ctx.save();ctx.translate(x,y);ctx.strokeStyle=valid?green:'#ff8a87';ctx.lineWidth=2;
  for(let i=0;i<4;i++){ctx.rotate(Math.PI/2);ctx.beginPath();ctx.moveTo(r-4,-7);ctx.lineTo(r,-7);ctx.lineTo(r,7);ctx.lineTo(r-4,7);ctx.stroke();}
  ctx.restore();
}
export function drawYiV2Aura(ctx:CanvasRenderingContext2D,p:SnapshotPlayer,v:InterpPos,clock:number){
  if(p.championId!=='masteryi')return;
  const r=Math.max(1,p.radius);
  ctx.save();ctx.translate(v.x,v.y);
  if(p.skills.W.active){
    const rr=r+5;arc(ctx,rr);ctx.fillStyle='rgba(157,240,159,.13)';ctx.fill();ctx.strokeStyle=light;ctx.lineWidth=1.6;ctx.stroke();
    for(let i=0;i<3;i++){
      const a=clock*1.2+i*tau/3;
      ctx.strokeStyle=green;ctx.lineWidth=2;arc(ctx,rr*.82,a,a+1.4);ctx.stroke();
      particle(ctx,fxTheme('masteryi_w'),Math.cos(a)*rr*.72,Math.sin(a)*rr*.72,4,a);
    }
  }
  if(p.skills.R.active){
    ctx.strokeStyle=gold;ctx.lineWidth=2;
    for(let i=0;i<3;i++){const a=clock*5+i*tau/3;arc(ctx,r+9,a,a+.8);ctx.stroke();}
    if(p.anim==='walk'){
      ctx.save();ctx.rotate(p.facing);ctx.strokeStyle='rgba(178,244,146,.62)';
      for(let i=0;i<3;i++){ctx.beginPath();ctx.moveTo(-r-5,(-1+i)*8);ctx.lineTo(-r-17-i*5,(-1+i)*8);ctx.stroke();}
      ctx.restore();
    }
  }
  ctx.restore();
}
