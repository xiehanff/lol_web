import type {SnapshotPlayer} from './protocol';
import type {ActiveVfx,InterpPos} from './renderer';

const tau=Math.PI*2,clamp=(n:number)=>Math.max(0,Math.min(1,n));
const steel='#295363',core='#74e8f3',shine='#eafffa',copper='#ffba87',pink='#f78eab';
const kinds=new Set(['vi_q_hit','vi_q_blocked','vi_w_proc','vi_e_cone','vi_r_slam','vi_shield']);
function arc(ctx:CanvasRenderingContext2D,r:number,start=0,end=tau){
  ctx.beginPath();ctx.arc(0,0,r,start,end);ctx.stroke();
}
function circle(ctx:CanvasRenderingContext2D,r:number){ctx.beginPath();ctx.arc(0,0,r,0,tau);}
function shockLines(ctx:CanvasRenderingContext2D,r:number,n:number,t:number,offset=0){
  for(let i=0;i<n;i++){
    const a=i*tau/n+offset,far=r*(.35+.65*t),near=far-r*(.10+.25*(1-t));
    ctx.beginPath();ctx.moveTo(Math.cos(a)*near,Math.sin(a)*near);
    ctx.lineTo(Math.cos(a)*far,Math.sin(a)*far);ctx.stroke();
  }
}
function hex(ctx:CanvasRenderingContext2D,x:number,y:number,rx:number,ry:number){
  ctx.beginPath();
  for(let i=0;i<6;i++){
    const a=(i+.5)*tau/6,px=x+Math.cos(a)*rx,py=y+Math.sin(a)*ry;
    if(i===0)ctx.moveTo(px,py);else ctx.lineTo(px,py);
  }
  ctx.closePath();
}
function sparks(ctx:CanvasRenderingContext2D,r:number,n:number,t:number){
  for(let i=0;i<n;i++){
    const a=i*2.399963,dist=r*(.22+.69*t)*(.72+(i%3)*.12);
    const x=Math.cos(a)*dist,y=Math.sin(a)*dist;
    ctx.save();ctx.translate(Math.round(x),Math.round(y));ctx.rotate(a);
    const length=2+7*(1-t);
    ctx.fillStyle=i%2?copper:core;ctx.fillRect(-length,0,length*2,2);
    ctx.fillStyle=shine;ctx.fillRect(-1,-1,3,3);ctx.restore();
  }
}
function drawEWave(ctx:CanvasRenderingContext2D,v:ActiveVfx,t:number){
  const r=v.radius,half=v.halfAngle??0;
  if(!(r>0&&half>0))return;
  ctx.rotate(v.angle??0);
  ctx.beginPath();ctx.moveTo(0,0);ctx.arc(0,0,r,-half,half);ctx.closePath();
  ctx.fillStyle='rgba(87,197,220,.12)';ctx.fill();
  ctx.strokeStyle='rgba(255,186,135,.72)';ctx.lineWidth=1.5;ctx.stroke();
  ctx.clip();
  // Shock fronts expand from the *primary target*, with a short metallic
  // fracture at the impact and a cyan pressure wave behind it.
  for(let i=0;i<3;i++){
    const front=r*clamp(.25+t*1.1-i*.16);
    if(front<=0)continue;
    ctx.strokeStyle=[shine,core,copper][i];ctx.lineWidth=[3,9,2][i];
    arc(ctx,front,-half,half);
  }
  for(let i=0;i<9;i++){
    const a=(i/8*2-1)*half*.84,tail=r*(.12+t*.55),end=Math.min(r,tail+r*.19);
    ctx.strokeStyle=i%3===0?copper:core;ctx.lineWidth=i%3===0?2:4;
    ctx.beginPath();ctx.moveTo(Math.cos(a)*tail,Math.sin(a)*tail);ctx.lineTo(Math.cos(a)*end,Math.sin(a)*end);ctx.stroke();
  }
  ctx.fillStyle=shine;ctx.fillRect(-4,-3,8,6);
}
function drawRadial(ctx:CanvasRenderingContext2D,v:ActiveVfx,t:number){
  const r=v.radius;
  // Server-authored center and radius; radial ornaments remain in this disc.
  circle(ctx,r);ctx.clip();
  if(v.kind==='vi_q_hit'||v.kind==='vi_q_blocked'){
    ctx.fillStyle=v.kind==='vi_q_blocked'?'rgba(255,186,135,.17)':'rgba(116,232,243,.2)';
    circle(ctx,r*(.30+.70*t));ctx.fill();
    ctx.strokeStyle=core;ctx.lineWidth=4;arc(ctx,r*(.20+.78*t));
    ctx.strokeStyle=shine;ctx.lineWidth=1.8;shockLines(ctx,r,8,t,.22);
    if(v.kind==='vi_q_blocked'){ctx.strokeStyle=copper;ctx.lineWidth=3;shockLines(ctx,r,7,t,.5);}
    sparks(ctx,r,8,t);
  }else if(v.kind==='vi_w_proc'){
    // Three broken armour plates identify the exact confirmed third hit.
    for(let i=0;i<3;i++){
      ctx.save();ctx.rotate(i*tau/3-Math.PI/2);
      const x=r*(.24+.53*t);
      ctx.beginPath();ctx.moveTo(x,-10);ctx.lineTo(x+8,-6);ctx.lineTo(x+8,6);ctx.lineTo(x,10);ctx.lineTo(x-5,0);ctx.closePath();
      ctx.fillStyle=steel;ctx.fill();ctx.strokeStyle=copper;ctx.lineWidth=2;ctx.stroke();
      ctx.strokeStyle=shine;ctx.beginPath();ctx.moveTo(x-5,0);ctx.lineTo(x+8,-2);ctx.stroke();ctx.restore();
    }
    ctx.strokeStyle=pink;ctx.lineWidth=2;arc(ctx,r*(.3+.65*t));
    ctx.strokeStyle=copper;ctx.lineWidth=2;shockLines(ctx,r,9,t);
  }else if(v.kind==='vi_r_slam'){
    // More weight than Q: a dense core followed by concentric impact rings,
    // copper debris and directional fissures. Not a second damaging zone.
    ctx.fillStyle='rgba(50,141,164,.25)';circle(ctx,r);ctx.fill();
    ctx.strokeStyle=core;ctx.lineWidth=6;arc(ctx,r*(.18+.78*t));
    ctx.strokeStyle=shine;ctx.lineWidth=2;arc(ctx,r*(.16+.80*t));
    ctx.strokeStyle=copper;ctx.lineWidth=3;arc(ctx,r*(.12+.66*t));
    ctx.strokeStyle=steel;ctx.lineWidth=5;shockLines(ctx,r,11,t,.17);
    ctx.strokeStyle=shine;ctx.lineWidth=1.5;shockLines(ctx,r,11,t,.17);
    sparks(ctx,r,13,t);
  }else{
    // Passive pop: six segmented cyan facets build outward and dissipate.
    ctx.strokeStyle=core;ctx.lineWidth=3;hex(ctx,0,0,r*(.35+.65*t),r*(.35+.65*t));ctx.stroke();
    ctx.strokeStyle=shine;ctx.lineWidth=1;hex(ctx,0,0,r*(.24+.52*t),r*(.24+.52*t));ctx.stroke();
    sparks(ctx,r,6,t);
  }
}
export function drawViV2Burst(ctx:CanvasRenderingContext2D,v:ActiveVfx,progress:number):boolean{
  if(!kinds.has(v.kind))return false;
  if(!(v.radius>0)||!Number.isFinite(progress))return true;
  const t=clamp(progress);
  ctx.save();ctx.translate(v.x,v.y);ctx.globalAlpha=Math.min(1,(1-t)*1.6);
  if(v.kind==='vi_e_cone')drawEWave(ctx,v,t);
  else drawRadial(ctx,v,t);
  ctx.restore();return true;
}
/** These overlays are live snapshot state, not locally predicted damage or timers. */
export function drawViV2Aura(ctx:CanvasRenderingContext2D,p:SnapshotPlayer,ip:InterpPos,clock:number){
  if(p.championId!=='vi'||!p.alive)return;
  if(!p.viQCharge?.active&&!p.viPassiveShieldActive&&!p.viEEmpowered&&!(p.viWAsBuff>0))return;
  ctx.save();ctx.translate(ip.x,ip.y-ip.z);
  if(p.viPassiveShieldActive){
    ctx.fillStyle='rgba(112,226,246,.055)';ctx.strokeStyle='rgba(112,226,246,.78)';ctx.lineWidth=2;
    hex(ctx,0,-34,44,52);ctx.fill();ctx.stroke();
    ctx.strokeStyle='rgba(201,251,255,.4)';ctx.lineWidth=1;
    // Small hexes hug the edges and do not cover the character's face.
    for(const [x,y] of [[-32,-47],[32,-47],[-32,-20],[32,-20],[0,9]]){
      hex(ctx,x,y,8,9);ctx.stroke();
    }
  }
  if(p.viQCharge?.active){
    const t=clamp(p.viQCharge.ratio),r=p.radius+9;
    ctx.strokeStyle=core;ctx.lineWidth=2;
    ctx.beginPath();ctx.ellipse(0,2,r,13,0,0,tau);ctx.stroke();
    ctx.strokeStyle=t>=.99?copper:shine;ctx.lineWidth=4;
    ctx.beginPath();ctx.ellipse(0,2,r,13,0,-Math.PI/2,-Math.PI/2+t*tau);ctx.stroke();
    // Inward energy ticks: cadence follows the authority charge ratio.
    const tick=clock*5;
    ctx.translate(Math.cos(p.facing)*11,-28+Math.sin(p.facing)*8);
    for(let i=0;i<7;i++){
      const a=i*tau/7+tick,dist=11+14*(1-((clock*2+i/7)%1));
      ctx.fillStyle=i%2===0?core:shine;
      ctx.fillRect(Math.round(Math.cos(a)*dist),Math.round(Math.sin(a)*dist),2+t*3,2);
    }
    ctx.translate(-Math.cos(p.facing)*11,28-Math.sin(p.facing)*8);
  }
  if(p.viEEmpowered||p.viWAsBuff>0){
    const accent=p.viEEmpowered?copper:core,r=p.radius+6;
    ctx.strokeStyle=accent;ctx.lineWidth=p.viEEmpowered?3:1.8;
    for(let i=0;i<3;i++){
      const a=i*tau/3+clock*.8;
      ctx.beginPath();ctx.ellipse(0,6,r,12,0,a,a+.55);ctx.stroke();
    }
    if(p.viEEmpowered){
      ctx.fillStyle=shine;
      for(const sign of [-1,1]){
        const a=p.facing+sign*.8,x=Math.cos(a)*22,y=-31+Math.sin(a)*15;
        ctx.fillRect(Math.round(x)-2,Math.round(y)-2,5,2);ctx.fillRect(Math.round(x),Math.round(y)-4,2,6);
      }
    }
  }
  ctx.restore();
}
/** Per-viewer confirmed W marks, replacing generic overlapping rings. Each
 * lit segment is one current stack. A third slot never persists after proc. */
export function drawViV2StackBadge(ctx:CanvasRenderingContext2D,x:number,y:number,stacks:number,radius=33){
  if(!(stacks>0))return;
  const count=Math.min(3,Math.floor(stacks));
  ctx.save();ctx.translate(x,y);
  for(let i=0;i<3;i++){
    const a=-Math.PI/2+i*tau/3;
    ctx.strokeStyle='rgba(12,21,32,.85)';ctx.lineWidth=6;
    ctx.beginPath();ctx.ellipse(0,0,radius,radius*.35,0,a+.15,a+tau/3-.15);ctx.stroke();
    if(i<count){
      ctx.strokeStyle=copper;ctx.lineWidth=3;
      ctx.beginPath();ctx.ellipse(0,0,radius,radius*.35,0,a+.15,a+tau/3-.15);ctx.stroke();
      ctx.fillStyle=shine;ctx.fillRect(Math.cos(a+.9)*radius-1,Math.sin(a+.9)*radius*.35-1,3,3);
    }
  }
  ctx.restore();
}
export function drawViV2DashTrail(ctx:CanvasRenderingContext2D,p:SnapshotPlayer,ip:InterpPos,clock:number):boolean{
  if(p.dashKind!=='vi_q'&&p.dashKind!=='vi_r')return false;
  const t=clamp(p.dashProgress??.5),power=Math.sin(Math.PI*t);
  const ult=p.dashKind==='vi_r',l=(ult?74:56)*(0.55+.45*power);
  ctx.save();ctx.translate(ip.x,ip.y-12-ip.z);ctx.rotate(p.dashAngle??p.facing);
  ctx.globalAlpha=(p.invisible||p.untargetable)?.24:.72;
  for(const side of [-1,1]){
    ctx.fillStyle=ult?copper:core;
    const y=side*(12+3*power);
    ctx.beginPath();ctx.moveTo(10,y*.43);ctx.lineTo(-l,y);ctx.lineTo(-l*.6,y*.4);ctx.lineTo(9,y*.1);ctx.closePath();ctx.fill();
    ctx.fillStyle=shine;ctx.fillRect(-l*.62,y*.64,Math.round(l*.37),2);
    ctx.fillStyle=steel;ctx.fillRect(-l,y*1.12,Math.round(l*.28),3);
  }
  ctx.globalAlpha*=.75;
  for(let i=0;i<5;i++){
    const phase=(clock*3+i*.19)%1,x=-l*(.32+phase*.68),y=Math.sin(i*2.4+clock*6)*14;
    ctx.fillStyle=i%2?copper:shine;ctx.fillRect(Math.round(x),Math.round(y),3+i%2,2);
  }
  ctx.restore();return true;
}
