import {softDisc} from './skillVisualField';
import {muzzleArtLead,PROJECTILE_HEIGHT} from '../../server/src/projectilePlane';
import type {SnapshotPlayer,SnapshotProjectile,SnapshotZone} from './protocol';
import type {ActiveVfx,InterpPos} from './renderer';
const ice='#b6efff',white='#effcff',blue='#568ede',tau=2*Math.PI;
type Point={x:number;y:number};
function gem(ctx:CanvasRenderingContext2D,x:number,y:number,r:number){ctx.fillStyle=ice;ctx.beginPath();ctx.moveTo(x+r,y);ctx.lineTo(x,y-r*.62);ctx.lineTo(x-r,y);ctx.lineTo(x,y+r*.62);ctx.closePath();ctx.fill();ctx.fillStyle=white;ctx.fillRect(x-1,y-1,2,2);}
function arc(ctx:CanvasRenderingContext2D,r:number,a:number,b:number){ctx.beginPath();ctx.arc(0,0,r,a,b);ctx.stroke();}
export function drawAsheV2Aura(ctx:CanvasRenderingContext2D,p:SnapshotPlayer,ip:InterpPos,clock:number){
 if(p.championId!=='ashe'||!p.skills.Q.active)return;
 ctx.save();ctx.translate(ip.x,ip.y-8-ip.z);ctx.globalAlpha=.88;ctx.strokeStyle=ice;ctx.lineWidth=2;
 ctx.save();ctx.scale(1,.46);for(let n=0;n<4;n++){const a=clock*1.3+n*tau/4;arc(ctx,33,a,a+.8);gem(ctx,Math.cos(a)*33,Math.sin(a)*33,3);}ctx.restore();
 ctx.rotate(p.facing);gem(ctx,25,-25,4+Math.sin(clock*13));ctx.restore();
}
/** Available painted wake behind a center-axis projectile. The launch
 * state is in the ground plane; displayed projectile coordinates are raised. */
export function asheRTrailClearance(p:SnapshotProjectile):number{
 const l=p.launch;if(!l)return Infinity;
 const angle=Math.atan2(p.vy,p.vx),facing=l.facing??angle,height=p.visualHeight??PROJECTILE_HEIGHT;
 const lead=(l.aimDistance??Infinity)<80?0:muzzleArtLead('ashe_r',facing,angle,l.aimDistance,undefined,height);
 const distance=(p.x-l.x)*Math.cos(angle)+(p.y-l.y+height)*Math.sin(angle);
 return Math.max(0,distance-lead);
}
export function drawAsheV2Projectile(ctx:CanvasRenderingContext2D,p:SnapshotProjectile,clock:number):boolean{
 const v=p.visual??'';if(!v.startsWith('ashe_'))return false;
 const r=Math.max(2,p.radius);
 if(v==='ashe_e'){
   const wing=r*(.72+.3*Math.sin(clock*22));ctx.fillStyle='#96c7ff';ctx.beginPath();ctx.moveTo(r*.9,0);ctx.lineTo(-r*.5,-wing);ctx.lineTo(-r*.82,-r*.22);ctx.lineTo(-r*.82,r*.22);ctx.lineTo(-r*.5,wing);ctx.closePath();ctx.fill();gem(ctx,0,0,r*.5);
 }else{
   const ult=v==='ashe_r',flurry=v==='ashe_q',len=r*(ult?4:3.1),width=r*(ult?.9:.47);
   const available=ult?asheRTrailClearance(p):Infinity,tail=Math.min(len,available),wake=Math.min(len*1.35,available);
   ctx.strokeStyle='rgba(126,201,255,.42)';ctx.lineWidth=width*.8;ctx.beginPath();ctx.moveTo(-wake,0);ctx.lineTo(0,0);ctx.stroke();
   ctx.fillStyle=blue;ctx.fillRect(-tail,-width*.30,tail+len*.5,width*.6);ctx.fillStyle=white;ctx.fillRect(-tail,-width*.13,tail+len*.32,width*.26);
   gem(ctx,ult?Math.max(width,len*.32):len*.32,0,width);
   if(ult){
     if(available>=len*.18+width*.64)gem(ctx,-len*.18,0,width*.64);
     if(available>=len*.72+width*.44)gem(ctx,-len*.72,0,width*.44);
   }
   if(flurry)for(const side of [-1,1]){ctx.strokeStyle=ice;ctx.lineWidth=1.5;ctx.beginPath();ctx.moveTo(-len*1.1,side*r*.57);ctx.lineTo(-r*.2,side*r*.57);ctx.stroke();}
 }
 const available=v==='ashe_r'?asheRTrailClearance(p):Infinity;
 for(let i=0;i<4;i++){
   const t=(clock*2+i*.25)%1,lag=r*(1+t*3),size=Math.max(.7,r*.16);
   if(lag+size>available)continue;
   ctx.globalAlpha=(1-t)*.8;gem(ctx,-lag,Math.sin(i*2.4+clock*6)*r*.7,size);
 }
 ctx.globalAlpha=1;return true;
}
export function drawAsheVision(ctx:CanvasRenderingContext2D,z:SnapshotZone,clock:number):boolean{
 if(z.visual!=='ashe_vision')return false;
 const r=z.radius,t=z.duration>0?z.remaining/z.duration:0;
 ctx.save();ctx.translate(z.x,z.y);softDisc(ctx,0,0,r,ice,.16);
 ctx.strokeStyle=ice;ctx.lineWidth=1.5;ctx.globalAlpha=.28+.36*Math.max(0,Math.min(1,t));
 for(let n=0;n<8;n++){const a=n*tau/8+clock*.35;gem(ctx,Math.cos(a)*r*.91,Math.sin(a)*r*.91,3);}
 arc(ctx,r*(.25+.66*(clock%1)),0,tau);ctx.restore();return true;
}
export function drawAsheV2Burst(ctx:CanvasRenderingContext2D,v:ActiveVfx,t:number):boolean{
 if(v.visual!=='ashe_r'||v.kind!=='hero_area')return false;
 const r=v.radius;ctx.save();ctx.translate(v.x,v.y);
 // Diffuse blast and scattered ice shards, without a drawn gameplay boundary.
 softDisc(ctx,0,0,r*(.25+.61*t),ice,.16*(1-t));
 for(let i=0;i<14;i++){
   const a=i*2.39996323,d=r*(.08+.65*t)*(.42+((i*7)%11)/19);
   ctx.globalAlpha=(1-t)*(.55+(i%4)*.12);
   gem(ctx,Math.cos(a)*d,Math.sin(a)*d,2+(1-t)*(2+i%3));
 }
 ctx.restore();return true;
}
export function drawAsheVolleyAim(ctx:CanvasRenderingContext2D,p:Point,angle:number,range:number,half:number){
 ctx.save();ctx.translate(p.x,p.y);ctx.rotate(angle);ctx.strokeStyle=ice;ctx.fillStyle='rgba(89,166,233,.10)';ctx.lineWidth=1.5;ctx.beginPath();ctx.moveTo(0,0);ctx.arc(0,0,range,-half,half);ctx.closePath();ctx.fill();ctx.stroke();
 ctx.setLineDash([5,8]);ctx.beginPath();ctx.moveTo(0,0);ctx.lineTo(range,0);ctx.stroke();ctx.setLineDash([]);
 // Ornamental outer-edge facets, no claim of extra projectile lanes.
 for(let i=0;i<5;i++){const a=-half+i*half/2;gem(ctx,Math.cos(a)*range,Math.sin(a)*range,4);}ctx.restore();
}
