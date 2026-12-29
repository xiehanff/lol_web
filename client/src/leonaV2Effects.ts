import type {SnapshotPlayer,SnapshotZone} from './protocol';
import type {ActiveVfx,InterpPos} from './renderer';
import type {AimPoint} from './aim';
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
export function drawLeonaTargetAim(ctx:CanvasRenderingContext2D,caster:AimPoint,target:AimPoint,r:number,valid:boolean,inRange:boolean){
 ctx.save();ctx.strokeStyle=inRange?LIGHT:'#ea9183';ctx.lineWidth=1.4;
 if(valid){ctx.setLineDash([4,7]);ctx.beginPath();ctx.moveTo(caster.x,caster.y);ctx.lineTo(target.x,target.y);ctx.stroke();ctx.setLineDash([]);}
 ctx.translate(target.x,target.y);arc(ctx,0,0,r);rays(ctx,r+2,7,8);
 ctx.fillStyle=ctx.strokeStyle;ctx.font='bold 11px sans-serif';ctx.textAlign='center';ctx.fillText(valid?(inRange?'E · 锁定':'E · 超出射程'):'E · 仅英雄',0,r+15);
 ctx.restore();
}
export function drawLeonaV2Zone(ctx:CanvasRenderingContext2D,z:SnapshotZone,clock:number):boolean{
 if(!['leona_w','leona_r','leona_r_center'].includes(z.visual))return false;
 const r=z.radius;if(!(r>0))return true;
 const t=Math.max(0,Math.min(1,z.remaining/Math.max(.01,z.duration)));
 const center=z.visual==='leona_r_center';
 ctx.save();ctx.translate(z.x,z.y);ctx.fillStyle=center?'rgba(255,239,155,.19)':'rgba(229,165,70,.09)';ctx.beginPath();ctx.arc(0,0,r,0,TAU);ctx.fill();
 ctx.strokeStyle=center?LIGHT:GOLD;ctx.lineWidth=center?2.6:1.8;arc(ctx,0,0,r);
 rays(ctx,r,Math.min(10,r*.16),center?8:16);
 ctx.globalAlpha=.56;ctx.strokeStyle=LIGHT;ctx.lineWidth=1.2;arc(ctx,0,0,r*.91);
 ctx.globalAlpha=.9;ctx.lineWidth=3;arc(ctx,0,0,r,-Math.PI/2,-Math.PI/2+TAU*t);
 if(center){ctx.globalAlpha=.8;ctx.rotate(clock*.35);sun(ctx,Math.min(19,r*.36));}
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
 if(!['leona_p','leona_q','leona_w','leona_e','leona_r'].includes(kind))return false;
 const r=v.radius;if(r<=0)return true;
 const fade=Math.max(0,1-t);ctx.save();ctx.translate(v.x,v.y);
 if(kind==='leona_e'&&v.x2!==undefined&&v.y2!==undefined){
  const len=Math.hypot(v.x2-v.x,v.y2-v.y);ctx.rotate(Math.atan2(v.y2-v.y,v.x2-v.x));
  ctx.strokeStyle=GOLD;ctx.globalAlpha=.7*fade;ctx.lineWidth=Math.min(r*2,12);ctx.beginPath();ctx.moveTo(0,0);ctx.lineTo(len,0);ctx.stroke();
  ctx.strokeStyle=LIGHT;ctx.globalAlpha=fade;ctx.lineWidth=2;ctx.beginPath();ctx.moveTo(0,0);ctx.lineTo(len,0);ctx.stroke();
  ctx.translate(len,0);sun(ctx,Math.min(13,r*.8));
 }else{
  ctx.fillStyle='rgba(244,187,82,.095)';ctx.beginPath();ctx.arc(0,0,r,0,TAU);ctx.fill();
  ctx.strokeStyle=GOLD;ctx.globalAlpha=fade;ctx.lineWidth=2.5;arc(ctx,0,0,r);arc(ctx,0,0,r*(.25+.75*t));
  ctx.strokeStyle=LIGHT;ctx.lineWidth=1.3;rays(ctx,r,Math.min(13,r*.28),kind==='leona_r'?16:8);
  sun(ctx,Math.min(r*.65,kind==='leona_r'?31:18));
 }
 ctx.restore();return true;
}
