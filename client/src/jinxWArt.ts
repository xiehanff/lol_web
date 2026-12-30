import type {SnapshotPlayer,SnapshotProjectile} from './protocol';
import type {InterpPos} from './renderer';
import {aimedMuzzleSegment} from './projectileMuzzle';

/** Locked W windup guide uses server geometry and disappears on inactive. */
export function drawJinxWGuide(ctx:CanvasRenderingContext2D,p:SnapshotPlayer,ip:InterpPos,clock=0){
  const w=p.skills.W;
  if(p.championId!=='jinx'||!p.alive||!w.active||(w.activeTimer??0)<=0||w.aimAngle===undefined||!w.geometry?.range)return;
  const segment=aimedMuzzleSegment('jinx','jinx_w',ip.x,ip.y,w.aimAngle,w.geometry.range,w.aimDistance??w.geometry.range);
  const points=segment.points;
  const path=()=>{ctx.beginPath();ctx.moveTo(points[0].x,points[0].y);for(let i=1;i<points.length;i++)ctx.lineTo(points[i].x,points[i].y);};
  ctx.save();ctx.strokeStyle='rgba(214,76,154,.44)';ctx.lineWidth=5;path();ctx.stroke();
  ctx.strokeStyle='#ff84ca';ctx.lineWidth=1.8;path();ctx.stroke();
  // The guide shares the trajectory including its tiny post-cursor transition.
  ctx.strokeStyle='#df8eff';ctx.lineWidth=1.4;ctx.setLineDash([12,28]);ctx.lineDashOffset=-clock*96;path();ctx.stroke();ctx.setLineDash([]);
  const end=segment.end;let previous=segment.start;
  for(let i=points.length-2;i>=0;i--)if(Math.hypot(end.x-points[i].x,end.y-points[i].y)>1e-6){previous=points[i];break;}
  const length=Math.max(1e-6,Math.hypot(end.x-previous.x,end.y-previous.y)),nx=(previous.y-end.y)*5/length,ny=(end.x-previous.x)*5/length;
  ctx.strokeStyle='#ffd2f0';ctx.lineWidth=1.5;
  ctx.beginPath();ctx.moveTo(end.x-nx,end.y-ny);ctx.lineTo(end.x+nx,end.y+ny);ctx.stroke();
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
