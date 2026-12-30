import type {SnapshotPlayer,SnapshotProjectile} from './protocol';
import type {InterpPos} from './renderer';
import {aimedMuzzleSegment} from './projectileMuzzle';

/** Locked W windup guide uses server geometry and disappears on inactive. */
export function drawJinxWGuide(ctx:CanvasRenderingContext2D,p:SnapshotPlayer,ip:InterpPos,clock=0){
  const w=p.skills.W;
  if(p.championId!=='jinx'||!p.alive||!w.active||(w.activeTimer??0)<=0||w.aimAngle===undefined||!w.geometry?.range)return;
  const segment=aimedMuzzleSegment('jinx','jinx_w',ip.x,ip.y,w.aimAngle,w.geometry.range,w.aimDistance??w.geometry.range);
  const dx=segment.end.x-segment.start.x,dy=segment.end.y-segment.start.y,range=Math.hypot(dx,dy);
  ctx.save();ctx.translate(segment.start.x,segment.start.y);ctx.rotate(Math.atan2(dy,dx));
  ctx.strokeStyle='rgba(214,76,154,.44)';ctx.lineWidth=5;
  ctx.beginPath();ctx.moveTo(0,0);ctx.lineTo(range,0);ctx.stroke();
  ctx.strokeStyle='#ff84ca';ctx.lineWidth=1.8;
  ctx.beginPath();ctx.moveTo(0,0);ctx.lineTo(range,0);ctx.stroke();
  // Moving laser ticks are decorative, and remain inside the locked line.
  ctx.strokeStyle='#df8eff';ctx.lineWidth=1.4;ctx.setLineDash([12,28]);ctx.lineDashOffset=-clock*96;
  ctx.beginPath();ctx.moveTo(0,-2.5);ctx.lineTo(range,-2.5);ctx.moveTo(0,2.5);ctx.lineTo(range,2.5);ctx.stroke();ctx.setLineDash([]);
  ctx.strokeStyle='#ffd2f0';ctx.lineWidth=1.5;
  ctx.beginPath();ctx.moveTo(range,-5);ctx.lineTo(range,5);ctx.stroke();
  ctx.restore();
}

export function drawJinxWProjectile(ctx:CanvasRenderingContext2D,p:SnapshotProjectile):boolean{
  if(p.visual!=='jinx_w')return false;
  const r=Math.max(.5,p.radius),length=r*4;
  ctx.save();
  ctx.fillStyle='rgba(214,76,154,.62)';
  ctx.beginPath();ctx.moveTo(-length,0);ctx.lineTo(-r,-r*.8);ctx.lineTo(0,-r);
  ctx.arc(0,0,r,-Math.PI/2,Math.PI/2);ctx.lineTo(-r,r*.8);ctx.closePath();ctx.fill();
  ctx.fillStyle='#c93b99';ctx.beginPath();ctx.moveTo(-length*.8,-r*.2);ctx.lineTo(-r,-r*.65);ctx.lineTo(r*.8,0);ctx.lineTo(-r,r*.65);ctx.lineTo(-length*.8,r*.2);ctx.closePath();ctx.fill();
  ctx.fillStyle='#ff84ca';ctx.fillRect(-length*.7,-r*.29,length*.7,r*.58);
  ctx.fillStyle='#ffefff';ctx.beginPath();ctx.ellipse(0,0,r*.7,r*.42,0,0,Math.PI*2);ctx.fill();
  ctx.strokeStyle='#f5b5ff';ctx.lineWidth=1.6;
  ctx.beginPath();ctx.moveTo(-length*.62,-r*.28);ctx.lineTo(-r*1.6,r*.33);ctx.lineTo(-r*.8,-r*.45);ctx.lineTo(0,r*.38);ctx.stroke();
  ctx.strokeStyle='#ed83bd';ctx.lineWidth=1.2;
  ctx.beginPath();ctx.moveTo(-r*2.6,-r*.45);ctx.lineTo(-r,-r*.8);ctx.lineTo(0,-r);ctx.moveTo(-r*2.6,r*.45);ctx.lineTo(-r,r*.8);ctx.lineTo(0,r);ctx.stroke();
  ctx.restore();return true;
}
