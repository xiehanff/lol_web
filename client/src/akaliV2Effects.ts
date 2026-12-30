import {softDisc} from './skillVisualField';
import type {ActiveVfx} from './renderer';
import type {SnapshotProjectile,SnapshotZone} from './protocol';
import {particle} from './skillFxParticle';
import {fxTheme} from './skillFxTheme';
import {directionOf,type ArtDirection} from './heroArtFrames';
const tau=Math.PI*2;
const jade='#7fe6b5',white='#e5fff0',teal='#2b8b78';
const clamp=(n:number)=>Math.max(0,Math.min(1,n));
// The 256px registered crouched cast-Q cell is displayed at 92 world
// units with the same foot pivot (.91 + 4) as renderActors.
const qBladeTips:Record<ArtDirection,readonly [number,number]>={
  down:[150,177],right:[250,139],up:[123,6],left:[14,147],
};
export function akaliQBladeTip(angle:number):{x:number;y:number}{
  const [x,y]=qBladeTips[directionOf(angle)];
  return {x:(x/256-.5)*92,y:(y/256-.91)*92+4};
}

function arc(ctx:CanvasRenderingContext2D,r:number,a=0,b=tau){ctx.beginPath();ctx.arc(0,0,r,a,b);}

export function drawAkaliV2Smoke(ctx:CanvasRenderingContext2D,z:SnapshotZone,clock:number):boolean{
  if(z.visual!=='akali_smoke')return false;
  const r=z.radius;
  if(r<=0)return true;
  ctx.save();ctx.translate(z.x,z.y);
  softDisc(ctx,0,0,r,'#182328',.65);
  ctx.save();arc(ctx,r);ctx.clip();
  for(let i=0;i<12;i++){
    const a=i*tau/12+clock*.17,dist=r*(.33+.31*(i%3)/2),puff=r*(.30+.07*Math.sin(clock*1.8+i));
    const x=Math.cos(a)*dist,y=Math.sin(a)*dist;
    const mist=ctx.createRadialGradient(x,y,0,x,y,puff);
    mist.addColorStop(0,i%2?'rgba(80,105,102,.46)':'rgba(27,40,44,.57)');mist.addColorStop(1,'rgba(40,65,64,0)');
    ctx.fillStyle=mist;ctx.fillRect(x-puff,y-puff,puff*2,puff*2);
  }
  ctx.restore();
  ctx.restore();return true;
}

/** Only the live projectile body and short trailing wake; transverse extent is authority radius. */
export function drawAkaliV2Shuriken(ctx:CanvasRenderingContext2D,p:SnapshotProjectile):boolean{
  if(p.visual!=='akali_e')return false;
  const r=Math.max(.5,p.radius);
  ctx.save();ctx.fillStyle='rgba(91,216,166,.28)';ctx.fillRect(-r*2.4,-r*.2,r*2.4,r*.4);
  for(let i=0;i<4;i++){
    ctx.rotate(Math.PI/2);
    ctx.beginPath();ctx.moveTo(-r*.23,-r*.23);ctx.lineTo(r,0);ctx.lineTo(r*.36,r*.32);ctx.lineTo(r*.1,r*.23);ctx.closePath();
    ctx.fillStyle=i%2?jade:white;ctx.fill();ctx.strokeStyle='#183d3b';ctx.lineWidth=1;ctx.stroke();
  }
  arc(ctx,r*.19);ctx.fillStyle='#253b37';ctx.fill();ctx.restore();return true;
}

/** Exact authority fan, travel segment or target-local E impact. No fake range. */
export function drawAkaliV2Cast(ctx:CanvasRenderingContext2D,v:ActiveVfx,t0:number):boolean{
  if(!['akali_q','akali_e','akali_r'].includes(v.visual??''))return false;
  const r=v.radius,t=clamp(t0),fade=clamp((1-t)*1.6);
  if(r<=0)return true;
  ctx.save();ctx.translate(v.x,v.y);
  if(v.visual==='akali_q'&&v.kind==='hero_cone'){
    const half=v.halfAngle??0;
    const angle=v.angle??0,tip=akaliQBladeTip(angle);
    // Render the authoritative fan at the weapon plane; neither direction
    // nor its reach are recomputed from a ground target.
    const lead=Math.max(0,Math.min(r*.3,tip.x*Math.cos(angle)+(tip.y+40)*Math.sin(angle)));
    ctx.translate(0,-40);ctx.rotate(angle);ctx.beginPath();ctx.moveTo(0,0);ctx.arc(0,0,r,-half,half);ctx.closePath();
    ctx.clip();ctx.globalAlpha=fade;
    for(let i=0;i<5;i++){
      const a=(-1+i/2)*half*.88,d=lead+(r-lead)*(.08+.86*t);
      const trailStart=t<.38?lead:Math.max(lead,d-r*.40);
      ctx.strokeStyle=teal;ctx.lineWidth=2.5;ctx.beginPath();ctx.moveTo(Math.cos(a)*trailStart,Math.sin(a)*trailStart);ctx.lineTo(Math.cos(a)*d,Math.sin(a)*d);ctx.stroke();
      ctx.strokeStyle=white;ctx.lineWidth=1;ctx.beginPath();ctx.moveTo(Math.cos(a)*d*.7,Math.sin(a)*d*.7);ctx.lineTo(Math.cos(a)*d,Math.sin(a)*d);ctx.stroke();
      particle(ctx,fxTheme('akali_q'),Math.cos(a)*d,Math.sin(a)*d,Math.min(9,r*.04),a);
    }
  }else if(v.visual==='akali_r'&&v.kind==='hero_line'){
    const dx=(v.x2??v.x)-v.x,dy=(v.y2??v.y)-v.y,len=Math.hypot(dx,dy);
    ctx.rotate(Math.atan2(dy,dx));ctx.beginPath();ctx.rect(0,-r,len,r*2);ctx.clip();
    for(const side of [-1,1]){
      ctx.globalAlpha=fade*.72;ctx.strokeStyle=jade;ctx.lineWidth=Math.max(3,r*.24);
      ctx.beginPath();ctx.moveTo(0,-side*r*.72);ctx.quadraticCurveTo(len*.35,side*r*.76,len,side*r*.1);ctx.stroke();
      ctx.lineWidth=1.2;ctx.strokeStyle=white;ctx.stroke();
      for(let i=0;i<5;i++){const x=(i+.5)*len/5;particle(ctx,fxTheme('akali_r'),x,side*r*.5*Math.sin((i+.5)*1.6),4,.2*side);}
    }
  }else if(v.visual==='akali_e'&&v.kind==='hero_area'){
    ctx.globalAlpha=fade;arc(ctx,r*(.4+.6*t));ctx.lineWidth=2;ctx.strokeStyle=jade;ctx.stroke();
    for(let i=0;i<6;i++){const a=i*tau/6+t*.45,d=r*(.3+.6*t);particle(ctx,fxTheme('akali_e'),Math.cos(a)*d,Math.sin(a)*d,4,a);}
  }else{ctx.restore();return false;}
  ctx.restore();return true;
}

/** Add only clipped ornament to the existing geometric aim; no added reach. */
export function drawAkaliV2FanAim(ctx:CanvasRenderingContext2D,x:number,y:number,angle:number,r:number,half:number):void{
  if(r<=0||half<=0)return;
  ctx.save();ctx.translate(x,y);ctx.rotate(angle);
  ctx.beginPath();ctx.moveTo(0,0);ctx.arc(0,0,r,-half,half);ctx.closePath();ctx.clip();
  const g=ctx.createLinearGradient(0,0,r,0);g.addColorStop(0,'rgba(80,167,128,.03)');g.addColorStop(1,'rgba(105,220,156,.20)');ctx.fillStyle=g;ctx.fillRect(0,-r,r,r*2);
  for(let i=0;i<5;i++){
    const a=(i/2-1)*half*.90;ctx.save();ctx.rotate(a);ctx.strokeStyle=jade;ctx.lineWidth=1.2;
    ctx.beginPath();ctx.moveTo(r*.18,0);ctx.lineTo(r*.86,0);ctx.stroke();
    ctx.fillStyle=white;ctx.beginPath();ctx.moveTo(r*.98,0);ctx.lineTo(r*.87,-4);ctx.lineTo(r*.9,0);ctx.lineTo(r*.87,4);ctx.closePath();ctx.fill();ctx.restore();
  }
  ctx.restore();ctx.save();ctx.translate(x,y);ctx.rotate(angle);arc(ctx,r,-half,half);ctx.strokeStyle=jade;ctx.lineWidth=2;ctx.stroke();ctx.restore();
}
