import type {ActiveVfx,GameRenderer} from './renderer';
import type {SnapshotProjectile,SnapshotZone} from './protocol';

type Point=[number,number];
function poly(ctx:CanvasRenderingContext2D,pts:Point[],fill:string){
  ctx.fillStyle=fill;ctx.beginPath();ctx.moveTo(...pts[0]);for(const pt of pts.slice(1))ctx.lineTo(...pt);ctx.closePath();ctx.fill();
}
const clamp=(x:number)=>Math.max(0,Math.min(1,x));
function capsule(ctx:CanvasRenderingContext2D,len:number,r:number){
  ctx.beginPath();ctx.moveTo(0,-r);ctx.lineTo(len,-r);ctx.arc(len,0,r,-Math.PI/2,Math.PI/2);
  ctx.lineTo(0,r);ctx.arc(0,0,r,Math.PI/2,Math.PI*1.5);ctx.closePath();
}
function lineFrame(ctx:CanvasRenderingContext2D,v:ActiveVfx,t:number){
  const dx=(v.x2??v.x)-v.x,dy=(v.y2??v.y)-v.y,len=Math.hypot(dx,dy),r=v.radius;
  if(len<=0||r<=0)return;
  const fade=Math.min(1,(1-t)*1.65);
  ctx.translate(v.x,v.y);ctx.rotate(Math.atan2(dy,dx));
  capsule(ctx,len,r);ctx.fillStyle='#c99a60';ctx.globalAlpha=v.telegraph?.13:fade*.13;ctx.fill();
  ctx.strokeStyle='#ffe4a6';ctx.globalAlpha=v.telegraph?.8:fade*.72;ctx.lineWidth=1.5;
  if(v.telegraph)ctx.setLineDash([8,7]);ctx.stroke();ctx.setLineDash([]);ctx.clip();
  if(v.telegraph){
    // Two rails show the second-stage corridor and converge into a bright spear tip.
    ctx.strokeStyle='#ebc47e';ctx.lineWidth=1.5;ctx.setLineDash([8,8]);ctx.lineDashOffset=-t*28;
    ctx.beginPath();ctx.moveTo(0,-r*.62);ctx.lineTo(len,-r*.62);ctx.moveTo(0,r*.62);ctx.lineTo(len,r*.62);ctx.stroke();ctx.setLineDash([]);
    const end=len*Math.min(.98,.12+t*.86);
    ctx.globalAlpha=.9;poly(ctx,[[end-8,-r*.4],[end+4,0],[end-8,r*.4],[end-4,0]],'#ffecc0');
    return;
  }
  const isXin=v.visual==='xinzhao_w',end=len*Math.min(1,.35+t*1.4);
  const shaft=Math.max(4,r*(isXin?.36:.65)),head=Math.min(isXin?44:32,Math.max(12,r*(isXin?3:2.6)),end*.6);
  ctx.globalAlpha=fade*.55;
  poly(ctx,[[0,-r*.18],[end-head,-r*.84],[end,0],[end-head,r*.84],[0,r*.18]],isXin?'#789fbc':'#d8a064');
  ctx.globalAlpha=fade*.92;
  poly(ctx,[[0,-shaft*.3],[end-head,-shaft*.5],[end-head,-r*.68],[end,0],[end-head,r*.68],[end-head,shaft*.5],[0,shaft*.3]],isXin?'#e3e9db':'#ffdeb0');
  ctx.globalAlpha=fade;poly(ctx,[[0,-1.5],[end-head*.55,-2],[end,0],[end-head*.55,2],[0,1.5]],'#fff8df');
  for(let i=0;i<4;i++){
    const x=end*(.24+i*.2),y=(i%2?-1:1)*r*.5;
    ctx.globalAlpha=fade*.8;ctx.fillStyle=isXin?'#c4e3f1':'#fff1ba';ctx.fillRect(x-9,y,13,2);
  }
}

function xinSweep(ctx:CanvasRenderingContext2D,v:ActiveVfx,t:number){
  const r=v.radius,h=Math.max(.01,v.halfAngle??0),fade=Math.min(1,(1-t)*1.65);
  if(r<=0)return;
  ctx.translate(v.x,v.y);ctx.rotate(v.angle??0);
  ctx.beginPath();ctx.moveTo(0,0);ctx.arc(0,0,r,-h,h);ctx.closePath();
  ctx.globalAlpha=fade*.11;ctx.fillStyle='#e2b56e';ctx.fill();
  ctx.globalAlpha=fade*.65;ctx.strokeStyle='#ffe4b1';ctx.lineWidth=1.5;ctx.stroke();ctx.clip();
  // The sweeping crescent follows the actual sector, unlike the straight second thrust.
  const sweep=-h+2*h*t;
  ctx.globalAlpha=fade*.52;ctx.fillStyle='#d7a361';
  ctx.beginPath();ctx.arc(0,0,r*.94,Math.max(-h,sweep-.55),Math.min(h,sweep+.18));ctx.arc(0,0,r*.62,Math.min(h,sweep+.18),Math.max(-h,sweep-.55),true);ctx.closePath();ctx.fill();
  ctx.globalAlpha=fade;ctx.strokeStyle='#fff1c9';ctx.lineWidth=Math.min(6,r*.08);
  ctx.beginPath();ctx.arc(0,0,r*.90,Math.max(-h,sweep-.62),Math.min(h,sweep+.18));ctx.stroke();
  ctx.strokeStyle='#f7c880';ctx.lineWidth=2;ctx.beginPath();ctx.arc(0,0,r*.69,Math.max(-h,sweep-.8),Math.min(h,sweep+.12));ctx.stroke();
  for(let i=0;i<5;i++){
    const a=Math.max(-h,Math.min(h,sweep-i*.16)),d=r*(.68+i*.052);
    ctx.fillStyle='#ffe6a5';ctx.fillRect(Math.cos(a)*d-2,Math.sin(a)*d-2,4,4);
  }
}

/** Specific ability animations override the reusable identity burst pipeline. */
export function drawSignatureBurst(ctx:CanvasRenderingContext2D,v:ActiveVfx,progress:number):boolean{
  const t=clamp(progress);
  if(v.visual==='pantheon_q'&&v.kind==='hero_line'||v.visual==='xinzhao_w'&&(v.kind==='hero_line'||v.kind==='hero_cone')){
    ctx.save();if(v.kind==='hero_cone')xinSweep(ctx,v,t);else lineFrame(ctx,v,t);ctx.restore();return true;
  }
  if(v.visual==='jinx_e'&&v.kind==='hero_area'){
    const r=v.radius,fade=Math.min(1,(1-t)*1.7);ctx.save();ctx.translate(v.x,v.y);
    ctx.beginPath();ctx.arc(0,0,r,0,Math.PI*2);ctx.fillStyle='#c970a4';ctx.globalAlpha=fade*.12;ctx.fill();
    ctx.strokeStyle='#f7a6d3';ctx.lineWidth=2;ctx.globalAlpha=fade*.85;ctx.stroke();ctx.clip();
    for(let i=0;i<8;i++){
      const a=i*Math.PI/4,d=r*(.2+.7*t),s=Math.max(2,r*.13);
      ctx.save();ctx.translate(Math.cos(a)*d,Math.sin(a)*d);ctx.rotate(a);
      ctx.globalAlpha=fade;poly(ctx,[[-s,-s*.7],[s,0],[-s,s*.7]],'#ffe0a3');ctx.restore();
    }
    // A short mechanical snap at the center, followed by small outward sparks.
    ctx.globalAlpha=fade;const jaw=r*.34,close=Math.max(0,1-t*4)*jaw*.6;
    for(const side of [-1,1]){
      ctx.save();ctx.translate(0,side*close);ctx.scale(1,side);
      poly(ctx,[[-jaw,-jaw*.30],[-jaw*.65,-jaw*.76],[jaw*.65,-jaw*.76],[jaw,-jaw*.30]],'#c87ba9');
      for(let i=-2;i<=2;i++)poly(ctx,[[i*jaw*.3-jaw*.13,-jaw*.3],[i*jaw*.3+jaw*.13,-jaw*.3],[i*jaw*.3,0]],'#fff0c3');
      ctx.restore();
    }
    ctx.strokeStyle='#e990c9';ctx.lineWidth=2;
    ctx.beginPath();ctx.arc(0,0,r*(.2+.75*t),0,Math.PI*2);ctx.stroke();ctx.restore();return true;
  }
  return false;
}

export function drawPantheonThrownSpear(ctx:CanvasRenderingContext2D,p:SnapshotProjectile):boolean{
  if(p.visual!=='pantheon_q_throw')return false;
  const r=Math.max(.5,p.radius);ctx.save();
  ctx.fillStyle='rgba(238,177,85,.36)';ctx.fillRect(-r*5.2,-r*.29,r*4.7,r*.58);
  ctx.fillStyle='#8c6342';ctx.fillRect(-r*3.9,-r*.18,r*3.5,r*.36);
  ctx.fillStyle='#e4b16c';ctx.fillRect(-r*3.9,-r*.075,r*3.5,r*.15);
  poly(ctx,[[-r*.75,-r*.72],[0,-r],[r,0],[0,r],[-r*.75,r*.72],[-r*.23,0]],'#dca85f');
  poly(ctx,[[0,-r*.68],[r*.9,0],[0,r*.68],[-r*.14,0]],'#fff2c6');
  poly(ctx,[[-r*.4,0],[r*.9,0],[0,r*.48]],'#f7d897');
  ctx.fillStyle='#fff2bc';ctx.fillRect(-r*1.2,-r*.47,r*.19,r*.94);
  ctx.restore();return true;
}

/** Jinx E is a mechanical jaw trap with a low-opacity true trigger perimeter.
 * Jaw animation and dashed/solid perimeter use the authoritative armed flag. */
export function drawJinxTrap(owner:GameRenderer,ctx:CanvasRenderingContext2D,z:SnapshotZone):boolean{
  if(z.visual!=='jinx_e_trap'&&z.visual!=='jinx_e_trap_arming')return false;
  const r=z.radius;if(r<=0)return true;
  const t=z.duration>0?clamp(z.remaining/z.duration):0,clock=owner.animClock;
  const arming=z.armed===false||z.visual.endsWith('_arming');
  ctx.save();ctx.translate(z.x,z.y);
  ctx.fillStyle='rgba(202,85,152,.025)';ctx.strokeStyle=arming?'rgba(234,199,143,.62)':'rgba(243,169,213,.40)';ctx.lineWidth=1;
  if(arming)ctx.setLineDash([4,4]);
  ctx.beginPath();ctx.arc(0,0,r,0,Math.PI*2);ctx.fill();ctx.stroke();ctx.setLineDash([]);
  const s=Math.min(12.75,r*.56);ctx.scale(s/10,s/10);
  // Gunmetal chassis, four feet, hot-pink jaw plates, tooth tips and warning lamp.
  for(const [x,y] of [[-8,-7],[-8,7],[8,-7],[8,7]]){ctx.fillStyle='#48546e';ctx.fillRect(x-2,y-2,4,4);ctx.fillStyle='#a3a2a9';ctx.fillRect(x-1,y-1,2,2);}
  poly(ctx,[[-9,-4],[-6,-8],[6,-8],[9,-4],[9,4],[6,8],[-6,8],[-9,4]],'#252235');
  poly(ctx,[[-8,-3],[-5,-6],[5,-6],[8,-3],[8,3],[5,6],[-5,6],[-8,3]],'#865079');
  const gap=arming? .25:1.8+.7*Math.sin(clock*8);
  for(const side of [-1,1]){
    ctx.save();ctx.translate(0,side*gap);ctx.scale(1,side);
    poly(ctx,[[-7,-4],[-4,-7],[4,-7],[7,-4],[5,-1],[-5,-1]],'#cb6b9c');
    for(let i=-4;i<=4;i+=2.5)poly(ctx,[[i,-2],[i+2,-2],[i+1,1]],'#fff0bd');
    ctx.restore();
  }
  ctx.fillStyle='#31243c';ctx.fillRect(-2,-2,4,4);
  ctx.fillStyle=arming?'#e8b259':Math.sin(clock*10)>0?'#fff1ae':'#e16c9e';ctx.fillRect(-1,-1,2,2);
  ctx.restore();
  if(t>0&&!arming){ctx.save();ctx.strokeStyle='rgba(246,175,216,.62)';ctx.lineWidth=1.25;ctx.beginPath();ctx.arc(z.x,z.y,r,-Math.PI/2,-Math.PI/2+Math.PI*2*t);ctx.stroke();ctx.restore();}
  return true;
}
