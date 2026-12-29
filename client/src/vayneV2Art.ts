import type {SnapshotPlayer,SnapshotProjectile} from './protocol';
import type {ActiveVfx,InterpPos} from './renderer';
const TAU=Math.PI*2;
const silver='#d9e6f6',edge='#fffaff',wine='#bd6b92';
type Point={x:number;y:number};
function arc(ctx:CanvasRenderingContext2D,r:number,a:number,b:number){ctx.beginPath();ctx.arc(0,0,r,a,b);ctx.stroke();}
function diamond(ctx:CanvasRenderingContext2D,x:number,y:number,s:number,color:string){ctx.fillStyle=color;ctx.beginPath();ctx.moveTo(x+s,y);ctx.lineTo(x,y+s*.55);ctx.lineTo(x-s,y);ctx.lineTo(x,y-s*.55);ctx.closePath();ctx.fill();}
export function drawVayneSilverStacks(ctx:CanvasRenderingContext2D,x:number,y:number,stacks:number,r:number){
  ctx.save();ctx.translate(x,y+2);ctx.scale(1,.46);
  for(let n=0;n<Math.min(2,stacks);n++){
    ctx.lineWidth=2.5;ctx.strokeStyle=silver;arc(ctx,r+2+n*5,-.22,2.95);
    ctx.strokeStyle='#737fa8';arc(ctx,r+2+n*5,3.15,6.1);
    diamond(ctx,0,r+2+n*5,4,edge);
  }ctx.restore();
}
export function drawVayneV2Aura(ctx:CanvasRenderingContext2D,p:SnapshotPlayer,ip:InterpPos,clock:number){
  if(p.championId!=='vayne'||(!p.vayneQEmpowered&&p.vayneRRemaining<=0))return;
  ctx.save();ctx.translate(ip.x,ip.y-5-ip.z);ctx.globalAlpha=p.invisible?.35:.8;
  if(p.vayneRRemaining>0){
    ctx.strokeStyle=wine;ctx.lineWidth=3;ctx.save();ctx.scale(1,.55);arc(ctx,34,0,TAU);
    ctx.strokeStyle=silver;ctx.lineWidth=1.4;for(let i=0;i<4;i++){const a=i*TAU/4+clock*.7;arc(ctx,39,a,a+.65);}
    ctx.restore();
    for(let j=0;j<5;j++){const a=clock*.9+j*TAU/5;diamond(ctx,Math.cos(a)*30,Math.sin(a)*10-((j*9+clock*20)%38),2.5,silver);}
  }
  if(p.vayneQEmpowered){ctx.rotate(p.facing);ctx.strokeStyle=edge;ctx.lineWidth=1.5;arc(ctx,30,-.52,.52);diamond(ctx,33,0,4,edge);}
  ctx.restore();
}
export function drawVayneBolt(ctx:CanvasRenderingContext2D,p:SnapshotProjectile,clock:number){
  const r=Math.max(1,p.radius);ctx.translate(p.x,p.y);ctx.rotate(Math.atan2(p.vy,p.vx));
  ctx.strokeStyle='rgba(128,169,223,.48)';ctx.lineWidth=r*.62;
  ctx.beginPath();ctx.moveTo(-r*4.4,0);ctx.lineTo(0,0);ctx.stroke();
  ctx.fillStyle='#8295b5';ctx.fillRect(-r*2.1,-r*.23,r*2.8,r*.46);
  diamond(ctx,r*.55,0,r*1.18,edge);
  ctx.fillStyle=p.kind==='vayne_e'?'#e3ddf8':'#c5dbf8';ctx.fillRect(-r*2,-r*.47,r*.35,r*.94);
  for(let i=0;i<3;i++){const t=(clock*5+i*.27)%1;ctx.globalAlpha=(1-t)*.75;diamond(ctx,-r*(1.75+t*3),Math.sin(i*2.2)*r*.42,Math.max(.8,r*.19),silver);}
}
export function drawVayneV2Burst(ctx:CanvasRenderingContext2D,v:ActiveVfx,t:number):boolean{
  if(!['vayne_tumble','vayne_r','vayne_wall_slam','vayne_w_proc'].includes(v.kind))return false;
  ctx.save();ctx.translate(v.x,v.y);ctx.globalAlpha=1-t;
  if(v.kind==='vayne_tumble'){
    const dx=(v.x2??v.x)-v.x,dy=(v.y2??v.y)-v.y,len=Math.hypot(dx,dy);
    ctx.rotate(Math.atan2(dy,dx));ctx.strokeStyle=wine;ctx.lineWidth=2;
    for(const y of [-7,7]){ctx.beginPath();ctx.moveTo(0,y*(1-t));ctx.lineTo(len,y);ctx.stroke();}
    for(let i=0;i<6;i++)diamond(ctx,len*i/6,Math.sin(i*2)*8*t,3*(1-t),silver);
  }else{
    const r=v.radius;ctx.strokeStyle=v.kind==='vayne_r'?wine:silver;ctx.lineWidth=3;arc(ctx,r*(.28+.72*t),0,TAU);
    for(let i=0;i<(v.kind==='vayne_w_proc'?3:10);i++){const a=i*(v.kind==='vayne_w_proc'?TAU/3:TAU/10)+t*.3,d=r*(.3+.7*t);diamond(ctx,Math.cos(a)*d,Math.sin(a)*d,5*(1-t)+1,edge);}
    if(v.kind==='vayne_wall_slam'){ctx.strokeStyle=wine;ctx.lineWidth=1.5;arc(ctx,r*(.15+.8*t),0,TAU);}
  }ctx.restore();return true;
}
export function drawVayneTumbleAim(ctx:CanvasRenderingContext2D,p:Point,angle:number,max:number,len:number){
  ctx.save();ctx.translate(p.x,p.y);ctx.strokeStyle='#91b2d4';ctx.lineWidth=1.5;ctx.setLineDash([4,5]);arc(ctx,max,0,TAU);ctx.setLineDash([]);ctx.rotate(angle);
  ctx.strokeStyle=silver;ctx.lineWidth=2;
  for(let i=16;i<=len;i+=18){ctx.beginPath();ctx.moveTo(i-7,-6);ctx.lineTo(i,0);ctx.lineTo(i-7,6);ctx.stroke();}
  ctx.translate(len,0);ctx.strokeStyle=len<max-.5?'#ffd088':silver;arc(ctx,8,0,TAU);ctx.restore();
}
export function drawVayneCondemnAim(ctx:CanvasRenderingContext2D,p:Point,angle:number,distance:number,requested:number,radius:number){
  ctx.save();ctx.translate(p.x,p.y);ctx.rotate(angle);ctx.strokeStyle=distance<requested-.5?'#ffd088':silver;ctx.lineWidth=2;
  const side=Math.max(3,radius*.42);
  for(const y of [-side,side]){ctx.beginPath();ctx.moveTo(0,y);ctx.lineTo(distance,y);ctx.stroke();}
  for(let x=18;x<distance;x+=20){ctx.beginPath();ctx.moveTo(x-6,-5);ctx.lineTo(x,0);ctx.lineTo(x-6,5);ctx.stroke();}
  ctx.translate(distance,0);ctx.beginPath();ctx.moveTo(0,-radius);ctx.lineTo(0,radius);ctx.stroke();
  if(distance<requested-.5){ctx.rotate(-angle);ctx.fillStyle='#ffd088';ctx.font='bold 12px sans-serif';ctx.fillText('撞墙',5,-10);}ctx.restore();
}
