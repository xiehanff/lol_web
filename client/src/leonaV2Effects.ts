import {softDisc} from './skillVisualField';
import {muzzleArtLead} from '../../server/src/projectilePlane';
import type {SnapshotPlayer,SnapshotProjectile,SnapshotZone} from './protocol';
import type {ActiveVfx,InterpPos} from './renderer';
const TAU=Math.PI*2,GOLD='#ffc760',LIGHT='#fff1b2',BRONZE='#a87939';
function arc(ctx:CanvasRenderingContext2D,x:number,y:number,r:number,start=0,end=TAU){
 if(r<=0)return;ctx.beginPath();ctx.arc(x,y,r,start,end);ctx.stroke();
}
function rays(ctx:CanvasRenderingContext2D,r:number,length:number,n=12,offset=0){
 for(let i=0;i<n;i++){const a=i*TAU/n+offset;ctx.beginPath();ctx.moveTo(Math.cos(a)*(r-length),Math.sin(a)*(r-length));ctx.lineTo(Math.cos(a)*r,Math.sin(a)*r);ctx.stroke();}
}
function sun(ctx:CanvasRenderingContext2D,r:number){
 ctx.fillStyle=LIGHT;ctx.beginPath();ctx.arc(0,0,r*.42,0,TAU);ctx.fill();
 ctx.strokeStyle=GOLD;ctx.lineWidth=1.5;arc(ctx,0,0,r*.62);rays(ctx,r,r*.22,8);
}
/** Precise cast indicator; visual ticks never imply additional range. */
export function drawLeonaSunAim(ctx:CanvasRenderingContext2D,x:number,y:number,r:number,inner?:number){
 if(r<=0)return;ctx.save();ctx.translate(x,y);ctx.fillStyle='rgba(245,184,73,.07)';ctx.beginPath();ctx.arc(0,0,r,0,TAU);ctx.fill();
 ctx.strokeStyle=GOLD;ctx.lineWidth=1.5;arc(ctx,0,0,r);rays(ctx,r,Math.min(8,r*.15),16);
 if(inner&&inner>0){ctx.fillStyle='rgba(255,234,149,.14)';ctx.beginPath();ctx.arc(0,0,inner,0,TAU);ctx.fill();ctx.strokeStyle=LIGHT;ctx.lineWidth=2;arc(ctx,0,0,inner);rays(ctx,inner,Math.min(8,inner*.2),8);}
 ctx.restore();
}
/** Travelling sword light, not a solid range indicator. The tail cannot
 * extend behind the authored sword tip during the first flight frames. */
export function drawLeonaV2Projectile(ctx:CanvasRenderingContext2D,p:SnapshotProjectile):boolean{
 if(p.visual!=='leona_e')return false;
 const r=p.radius;if(!(r>0))return true;
 const a=p.launch?.facing??Math.atan2(p.vy,p.vx);
 const lead=(p.launch?.aimDistance??Infinity)<80?0:muzzleArtLead('leona_e',a,a,p.launch?.aimDistance);
 const distance=p.launch?Math.max(0,(p.x-p.launch.x)*Math.cos(a)+(p.y-p.launch.y+(p.visualHeight??40))*Math.sin(a)-lead):r*2.8;
 const tail=Math.min(r*2.8,distance);
 ctx.save();
 for(const [scale,color,alpha] of [[.84,'#e6a23e',.35],[.53,GOLD,.85],[.19,LIGHT,1]] as const){
  const h=r*scale,head=r*.65;
  ctx.globalAlpha=alpha;ctx.fillStyle=color;ctx.beginPath();
  ctx.moveTo(-tail,0);ctx.quadraticCurveTo(-tail*.28,-h*1.55,head,0);
  ctx.quadraticCurveTo(-tail*.28,h*1.55,-tail,0);ctx.closePath();ctx.fill();
 }
 ctx.restore();return true;
}
export function drawLeonaV2Zone(ctx:CanvasRenderingContext2D,z:SnapshotZone,clock:number):boolean{
 if(!['leona_w','leona_r','leona_r_center'].includes(z.visual))return false;
 const r=z.radius;if(!(r>0))return true;
 const t=Math.max(0,Math.min(1,z.remaining/Math.max(.01,z.duration)));
 const center=z.visual==='leona_r_center';
 ctx.save();ctx.translate(z.x,z.y);
 softDisc(ctx,0,0,r,center?LIGHT:GOLD,center?.42:.22);
 // Core sun and moving rays communicate imminent impact, not an exact outline.
 ctx.globalAlpha=.68;ctx.rotate(clock*.35);sun(ctx,Math.min(center?19:25,r*.34));
 ctx.strokeStyle=center?LIGHT:GOLD;ctx.lineWidth=2;rays(ctx,r*(.55+.24*t),Math.min(9,r*.14),center?8:12,clock*.25);
 ctx.restore();return true;
}
export function drawLeonaV2Aura(ctx:CanvasRenderingContext2D,p:SnapshotPlayer,ip:InterpPos,clock:number){
 if(!p.alive||p.championId!=='leona')return;
 ctx.save();ctx.translate(ip.x,ip.y);
 if(p.skills.W.active){
  const r=p.radius+5;ctx.strokeStyle=GOLD;ctx.globalAlpha=.72;ctx.lineWidth=2.2;arc(ctx,0,0,r);ctx.strokeStyle=LIGHT;rays(ctx,r,5,8,clock*.25);
  // Close body resistance aura, not another damage radius.
  ctx.globalAlpha=.32;ctx.strokeStyle=BRONZE;arc(ctx,0,0,r*.78);
 }
 if(p.skills.Q.active){ctx.globalAlpha=.9;ctx.save();ctx.translate(Math.cos(p.facing)*p.radius*.75,Math.sin(p.facing)*p.radius*.75-16);sun(ctx,10);ctx.restore();}
 ctx.restore();
}
export function drawLeonaPMark(ctx:CanvasRenderingContext2D,x:number,y:number,r:number){
 ctx.save();ctx.translate(x,y);ctx.strokeStyle=GOLD;ctx.lineWidth=1.8;ctx.setLineDash([4,5]);ctx.beginPath();ctx.ellipse(0,3,r+7,Math.max(8,r*.45),0,0,TAU);ctx.stroke();ctx.setLineDash([]);
 ctx.translate(0,-12);sun(ctx,8);ctx.restore();
}
export function drawLeonaV2Burst(ctx:CanvasRenderingContext2D,v:ActiveVfx,t:number):boolean{
 const kind=v.visual??'';
 if(!['leona_p','leona_q','leona_w','leona_r'].includes(kind))return false;
 const r=v.radius;if(r<=0)return true;
 const fade=Math.max(0,1-t);ctx.save();ctx.translate(v.x,v.y);
 ctx.fillStyle='rgba(244,187,82,.095)';ctx.beginPath();ctx.arc(0,0,r,0,TAU);ctx.fill();
 ctx.strokeStyle=GOLD;ctx.globalAlpha=fade;ctx.lineWidth=2.5;arc(ctx,0,0,r*(.25+.68*t));
 ctx.strokeStyle=LIGHT;ctx.lineWidth=1.3;rays(ctx,r,Math.min(13,r*.28),kind==='leona_r'?16:8);
 sun(ctx,Math.min(r*.65,kind==='leona_r'?31:18));
 ctx.restore();return true;
}
