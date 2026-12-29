import {softDisc} from './skillVisualField';
import type {SnapshotProjectile,SnapshotPlayer} from './protocol';
import type {ActiveVfx,InterpPos} from './renderer';
import {particle} from './skillFxParticle';
import {fxTheme} from './skillFxTheme';
const tau=Math.PI*2,chi='#8cede1',light='#eaffdd',gold='#ffd39d';
const clamp=(v:number)=>Math.max(0,Math.min(1,v));
function arc(ctx:CanvasRenderingContext2D,r:number,start=0,end=tau){ctx.beginPath();ctx.arc(0,0,r,start,end);}
export function drawLeeV2Wave(ctx:CanvasRenderingContext2D,p:SnapshotProjectile):boolean{
  if(p.visual!=='leesin_q')return false;
  const r=Math.max(.5,p.radius);
  ctx.save();
  for(let i=1;i<=3;i++){
    const x=-(i-1)*r*.78;ctx.save();ctx.translate(x,0);
    ctx.strokeStyle=i===1?chi:'rgba(115,226,197,.52)';ctx.lineWidth=Math.max(1,r*.13);arc(ctx,r*(1-.17*(i-1)),-Math.PI*.65,Math.PI*.65);ctx.stroke();ctx.restore();
  }
  arc(ctx,r*.62);ctx.fillStyle='rgba(121,241,190,.48)';ctx.fill();arc(ctx,r*.27);ctx.fillStyle=light;ctx.fill();ctx.restore();return true;
}
export function drawLeeV2Burst(ctx:CanvasRenderingContext2D,v:ActiveVfx,t0:number):boolean{
  if(!['leesin_q','leesin_w','leesin_e','leesin_r'].includes(v.visual??''))return false;
  const r=v.radius,t=clamp(t0),fade=clamp((1-t)*1.8);if(r<=0)return true;
  ctx.save();ctx.translate(v.x,v.y);ctx.globalAlpha=fade;
  if(v.visual==='leesin_r'&&v.kind==='hero_line'){
    const dx=(v.x2??v.x)-v.x,dy=(v.y2??v.y)-v.y,len=Math.hypot(dx,dy);
    ctx.rotate(Math.atan2(dy,dx));ctx.beginPath();ctx.rect(0,-r,len,r*2);ctx.clip();
    // Dragon-like stepped energy spine clipped to the actual victim sweep.
    for(let i=0;i<8;i++){
      const x=i*len/8;ctx.strokeStyle=i%2?chi:gold;ctx.lineWidth=2.5;ctx.beginPath();
      ctx.moveTo(x,-r*.75);ctx.lineTo(x+len*.12,0);ctx.lineTo(x,r*.75);ctx.stroke();
      particle(ctx,fxTheme('leesin_r'),x,r*.45*Math.cos(i*2),5,0);
    }
    ctx.strokeStyle=light;ctx.lineWidth=2;ctx.beginPath();ctx.moveTo(0,0);ctx.lineTo(len,0);ctx.stroke();
  }else if(v.kind==='hero_area'){
    ctx.save();arc(ctx,r);ctx.clip();
    for(let i=0;i<3;i++){
      const d=r*clamp(.12+t*1.15-i*.17);
      ctx.strokeStyle=i===0?chi:i===1?light:gold;ctx.lineWidth=i===0?5:1.8;arc(ctx,d);ctx.stroke();
    }
    for(let i=0;i<10;i++){
      const a=i*tau/10,d=r*(.15+.74*t);
      particle(ctx,fxTheme(v.visual),Math.cos(a)*d,Math.sin(a)*d,4,a);
    }
    ctx.restore();
    softDisc(ctx,0,0,r,v.visual==='leesin_w'?light:chi,.24);
  }else{ctx.restore();return false;}
  ctx.restore();return true;
}
/** The two passive attack charges are a visual state, not extra range. */
export function drawLeeV2Passive(ctx:CanvasRenderingContext2D,p:SnapshotPlayer,ip:InterpPos,clock:number){
  if(p.championId!=='leesin'||!p.skills.passiveActive)return;
  const charges=Math.max(0,Math.min(2,p.skills.passiveStacks??0)),a=clock*3;
  ctx.save();ctx.translate(ip.x,ip.y-9-ip.z);
  for(let i=0;i<charges;i++){ctx.save();ctx.rotate(a+i*Math.PI);ctx.strokeStyle=chi;ctx.globalAlpha=.75;ctx.lineWidth=2;ctx.beginPath();ctx.ellipse(0,0,p.radius*.85,p.radius*.4,0,-.6,.6);ctx.stroke();ctx.restore();}
  ctx.restore();
}
export function drawLeeV2LineAim(ctx:CanvasRenderingContext2D,len:number,half:number){
  if(len<=0||half<=0)return;
  ctx.save();ctx.beginPath();ctx.rect(0,-half,len,half*2);ctx.clip();
  ctx.strokeStyle=chi;ctx.lineWidth=1.5;
  for(let x=16;x<len;x+=32){ctx.beginPath();ctx.moveTo(x-7,-half*.7);ctx.lineTo(x+2,0);ctx.lineTo(x-7,half*.7);ctx.stroke();}
  ctx.restore();
}
