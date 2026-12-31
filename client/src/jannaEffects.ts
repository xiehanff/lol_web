import {lineBridgeDistance} from './aim';
import {projectileWallMargin} from '../../server/src/projectilePlane';
import type {MapConfig,SnapshotPlayer,SnapshotProjectile,SnapshotZone} from './protocol';
import type {ActiveVfx} from './renderer';
const TAU=Math.PI*2,PALE='#ecfffc',TEAL='#74ddd8';
function wisp(ctx:CanvasRenderingContext2D,x:number,y:number,rx:number,ry:number,phase:number,opacity:number){
  ctx.save();ctx.translate(x,y);ctx.globalAlpha=opacity;
  ctx.strokeStyle=TEAL;ctx.lineWidth=3;ctx.lineCap='round';ctx.beginPath();
  ctx.ellipse(0,0,rx,ry,0,phase,phase+Math.PI*.68);ctx.stroke();
  ctx.strokeStyle=PALE;ctx.lineWidth=1.3;ctx.beginPath();
  ctx.ellipse(0,0,rx*.94,ry*.94,0,phase+.18,phase+Math.PI*.48);ctx.stroke();ctx.restore();
}
function tornado(ctx:CanvasRenderingContext2D,x:number,y:number,r:number,clock:number,scale=1){
  ctx.save();ctx.translate(x,y);ctx.scale(scale,scale);
  const g=ctx.createRadialGradient(0,-r*.75,0,0,-r*.75,r*1.25);g.addColorStop(0,'rgba(208,255,251,.22)');g.addColorStop(1,'rgba(115,222,216,0)');
  ctx.fillStyle=g;ctx.fillRect(-r*1.25,-r*2,r*2.5,r*2.5);
  for(let i=0;i<5;i++){
    const f=i/4,rx=r*(.3+f*.65),h=-f*r*1.6;
    wisp(ctx,Math.sin(clock*3+i)*r*.08,h,rx,rx*.24,clock*7+i*1.8,.56+f*.32);
    wisp(ctx,0,h,rx*.85,rx*.2,clock*7+i*1.8+3,.36);
  }
  for(let i=0;i<12;i++){const f=((clock*1.5+i/12)%1),a=clock*7+i*2.4;ctx.fillStyle=i%3?TEAL:PALE;ctx.globalAlpha=(1-f)*.8;ctx.fillRect(Math.cos(a)*r*(.35+.6*f),-f*r*1.75+Math.sin(a)*r*.16,2+f*2,2);}
  ctx.restore();
}
export function drawJannaProjectile(ctx:CanvasRenderingContext2D,p:SnapshotProjectile,clock:number):boolean{
  if(p.visual==='janna_q'){
    // Already rotated by the projectile layer; keep a vertical funnel in screen space.
    ctx.save();ctx.rotate(-Math.atan2(p.vy,p.vx));tornado(ctx,0,0,p.radius,clock);ctx.restore();return true;
  }
  if(p.visual==='janna_aa'){wisp(ctx,0,0,9,4,clock*10,.9);ctx.fillStyle=PALE;ctx.beginPath();ctx.arc(0,0,4,0,TAU);ctx.fill();return true;}
  if(p.visual!=='janna_w')return false;
  ctx.save();ctx.fillStyle=TEAL;ctx.beginPath();ctx.ellipse(0,0,10,6,0,0,TAU);ctx.fill();
  ctx.fillStyle=PALE;for(const side of [-1,1]){ctx.beginPath();ctx.moveTo(4,0);ctx.quadraticCurveTo(-5,side*(14+Math.sin(clock*22)*3),-15,side*8);ctx.quadraticCurveTo(-6,side*3,0,0);ctx.fill();}
  ctx.fillStyle='#fff8d2';ctx.beginPath();ctx.arc(5,-2,2,0,TAU);ctx.fill();ctx.restore();return true;
}
export function drawJannaZone(ctx:CanvasRenderingContext2D,z:SnapshotZone,clock:number):boolean{
  if(z.visual==='janna_q_charge'){tornado(ctx,z.x,z.y,z.radius,clock,.7+.3*Math.sin(clock*3)**2);return true;}
  if(z.visual!=='janna_r')return false;
  ctx.save();ctx.translate(z.x,z.y);
  const g=ctx.createRadialGradient(0,0,0,0,0,z.radius);g.addColorStop(0,'rgba(110,238,213,.22)');g.addColorStop(.72,'rgba(110,238,213,.10)');g.addColorStop(1,'rgba(110,238,213,0)');
  ctx.fillStyle=g;ctx.fillRect(-z.radius,-z.radius,z.radius*2,z.radius*2);
  for(let i=0;i<16;i++){const a=clock*.9+i*TAU/9,d=z.radius*(.25+.62*((i%4)/4));wisp(ctx,Math.cos(a)*d,Math.sin(a)*d,28+i%3*9,12,a,.6);ctx.fillStyle=PALE;ctx.globalAlpha=.35+.25*Math.sin(clock*3+i);ctx.fillRect(Math.cos(a+.22)*d,Math.sin(a+.22)*d,2+i%3,2+i%3);}
  ctx.restore();return true;
}
export function drawJannaBurst(ctx:CanvasRenderingContext2D,v:ActiveVfx,t:number):boolean{
  if(!v.visual?.startsWith('janna_'))return false;
  const r=v.radius??30;
  for(let i=0;i<8;i++){
    const a=i*TAU/8+t*3,d=r*(.28+.72*t);
    wisp(ctx,v.x+Math.cos(a)*d,v.y+Math.sin(a)*d,9+12*(1-t),5,a,(1-t)*.75);
  }
  return true;
}

// Owner-only targeting indicator: the stationary cast origin and angle are
// authoritative, even if Janna moves or the pointer changes during charge.
export function drawJannaChargeAim(ctx:CanvasRenderingContext2D,p:SnapshotPlayer,zones:readonly SnapshotZone[],map:MapConfig):boolean{
  const q=p.skills.Q,g=q.geometry,zone=zones.find(z=>z.ownerId===p.id&&z.visual==='janna_q_charge');
  if(p.championId!=='janna'||!q.active||!g||!zone||zone.angle===undefined)return false;
  const a=zone.angle,half=g.corridorRadius??zone.radius,dx=Math.cos(a),dy=Math.sin(a);
  const length=lineBridgeDistance(map,zone.x,zone.y,dx,dy,g.range,projectileWallMargin(zone.x,zone.y,half,map));
  ctx.save();ctx.translate(zone.x,zone.y);ctx.rotate(a);
  const gradient=ctx.createLinearGradient(0,0,Math.max(1,length),0);gradient.addColorStop(0,'rgba(105,232,218,.06)');gradient.addColorStop(1,'rgba(105,232,218,.22)');
  ctx.fillStyle=gradient;ctx.fillRect(0,-half,length,half*2);
  ctx.strokeStyle=TEAL;ctx.lineWidth=1.5;ctx.setLineDash([7,6]);ctx.strokeRect(0,-half,length,half*2);ctx.setLineDash([]);
  ctx.fillStyle=PALE;ctx.beginPath();ctx.moveTo(length,0);ctx.lineTo(Math.max(0,length-16),-9);ctx.lineTo(Math.max(0,length-16),9);ctx.fill();ctx.restore();
  return true;
}
