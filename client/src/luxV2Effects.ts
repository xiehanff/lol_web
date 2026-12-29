import type {SnapshotProjectile,SnapshotZone} from './protocol';
import type {ActiveVfx} from './renderer';
const GOLD='#ffdc82',WHITE='#fff8dc',BLUE='#9cdcff',DARK='#997b42',tau=Math.PI*2;
const clamp=(t:number)=>Math.max(0,Math.min(1,t));
function circle(ctx:CanvasRenderingContext2D,r:number){ctx.beginPath();ctx.arc(0,0,r,0,tau);}
function diamond(ctx:CanvasRenderingContext2D,x:number,y:number,r:number){ctx.beginPath();ctx.moveTo(x,y-r);ctx.lineTo(x+r,y);ctx.lineTo(x,y+r);ctx.lineTo(x-r,y);ctx.closePath();}
function petal(ctx:CanvasRenderingContext2D,r:number,t:number,color:string,n=6){
  ctx.fillStyle=color;
  for(let i=0;i<n;i++){const a=i*tau/n+t;diamond(ctx,Math.cos(a)*r,Math.sin(a)*r,2.5);ctx.fill();}
}
/** Distinct Q binding, W return and E orb silhouettes, using the actual
 * projectile radius and direction already set by renderHeroEffects. */
export function drawLuxV2Projectile(ctx:CanvasRenderingContext2D,p:SnapshotProjectile,clock:number):boolean{
  const v=p.visual;if(!v||!['lux_q','lux_w','lux_w_return','lux_e_flight'].includes(v))return false;
  const r=p.radius;if(!(r>0))return true;
  const shield=v.startsWith('lux_w'),color=shield?BLUE:GOLD;ctx.save();
  ctx.globalAlpha=.18;ctx.fillStyle=color;circle(ctx,r);ctx.fill();ctx.clip();
  ctx.globalAlpha=1;
  if(shield){
    ctx.rotate(clock*(v==='lux_w_return'?-10:10));ctx.strokeStyle=BLUE;ctx.lineWidth=2;
    ctx.beginPath();ctx.ellipse(0,0,r*.88,r*.4,0,0,tau);ctx.stroke();
    ctx.beginPath();ctx.ellipse(0,0,r*.88,r*.4,Math.PI/2,0,tau);ctx.stroke();
    ctx.fillStyle=WHITE;diamond(ctx,0,0,r*.28);ctx.fill();
  }else{
    const g=ctx.createRadialGradient(0,0,0,0,0,r);g.addColorStop(0,WHITE);g.addColorStop(.42,color);g.addColorStop(1,'rgba(255,200,90,0)');
    ctx.fillStyle=g;circle(ctx,r);ctx.fill();
    ctx.strokeStyle=WHITE;ctx.lineWidth=1.8;
    ctx.beginPath();ctx.ellipse(0,0,r*.84,r*.39,clock*3,0,tau);ctx.stroke();
    if(v==='lux_q'){ctx.beginPath();ctx.ellipse(0,0,r*.84,r*.39,-clock*3,0,tau);ctx.stroke();}
  }
  petal(ctx,r*.8,clock*5,color,4);ctx.restore();return true;
}
/** E zone countdown is the server remaining/duration, not a new timer. */
export function drawLuxV2Zone(ctx:CanvasRenderingContext2D,z:SnapshotZone,clock:number):boolean{
  if(z.visual!=='lux_e')return false;const r=z.radius;if(!(r>0))return true;
  const remaining=z.duration>0?clamp(z.remaining/z.duration):0;
  ctx.save();ctx.translate(z.x,z.y);circle(ctx,r);
  const g=ctx.createRadialGradient(0,0,0,0,0,r);g.addColorStop(0,'rgba(255,229,138,.32)');g.addColorStop(.6,'rgba(255,215,102,.06)');g.addColorStop(1,'rgba(255,199,74,.19)');
  ctx.fillStyle=g;ctx.fill();ctx.strokeStyle=GOLD;ctx.lineWidth=1.8;ctx.stroke();ctx.clip();
  ctx.strokeStyle=GOLD;ctx.globalAlpha=.8;ctx.lineWidth=3.5;ctx.beginPath();ctx.arc(0,0,r-3,-Math.PI/2,-Math.PI/2+tau*remaining);ctx.stroke();
  ctx.globalAlpha=.45;ctx.lineWidth=1;circle(ctx,r*.71);ctx.stroke();ctx.setLineDash([3,7]);circle(ctx,r*.4);ctx.stroke();ctx.setLineDash([]);
  ctx.globalAlpha=.85;petal(ctx,r*.73,clock*.8,GOLD,8);petal(ctx,r*.38,-clock*1.4,WHITE,4);
  ctx.fillStyle=WHITE;diamond(ctx,0,0,7+Math.sin(clock*3)*2);ctx.fill();
  ctx.restore();return true;
}
/** Exact server line segment and capsule are preserved. Charge warning never
 * masquerades as the damaging beam; impact effects are clipped to its hull. */
export function drawLuxV2Burst(ctx:CanvasRenderingContext2D,v:ActiveVfx,progress:number):boolean{
  if(v.visual!=='lux_r'&&v.visual!=='lux_e'&&v.visual!=='lux_p'&&v.visual!=='lux_w')return false;
  const r=v.radius,t=clamp(progress),fade=1-t;if(!(r>0))return true;
  ctx.save();ctx.translate(v.x,v.y);
  if(v.visual==='lux_r'){
    const dx=(v.x2??v.x)-v.x,dy=(v.y2??v.y)-v.y,len=Math.hypot(dx,dy);
    if(len>0){
      ctx.rotate(Math.atan2(dy,dx));ctx.beginPath();ctx.moveTo(0,-r);ctx.lineTo(len,-r);ctx.arc(len,0,r,-Math.PI/2,Math.PI/2);ctx.lineTo(0,r);ctx.arc(0,0,r,Math.PI/2,Math.PI*1.5);ctx.closePath();
      ctx.fillStyle=v.telegraph?'rgba(255,213,117,.10)':'rgba(255,213,117,.23)';ctx.fill();ctx.strokeStyle=GOLD;ctx.globalAlpha=v.telegraph?.85:fade;ctx.lineWidth=1.7;if(v.telegraph)ctx.setLineDash([12,7]);ctx.stroke();ctx.setLineDash([]);ctx.clip();
      if(v.telegraph){
        ctx.strokeStyle=WHITE;ctx.lineWidth=1+t*2;ctx.beginPath();ctx.moveTo(0,0);ctx.lineTo(len,0);ctx.stroke();
        ctx.fillStyle=GOLD;for(let i=0;i<8;i++){const x=len*(i+.5)/8;diamond(ctx,x,0,3+t*4);ctx.fill();}
      }else{
        ctx.globalAlpha=fade;ctx.lineCap='round';
        for(const [width,color] of [[r*1.8,'#d7974b'],[r*1.22,GOLD],[r*.64,WHITE],[Math.max(2,r*.18),'#ffffff']] as const){ctx.strokeStyle=color;ctx.lineWidth=width;ctx.beginPath();ctx.moveTo(0,0);ctx.lineTo(len,0);ctx.stroke();}
        ctx.fillStyle=WHITE;for(let i=0;i<8;i++){const x=len*(i+.5)/8;diamond(ctx,x,r*.4*Math.sin(i+t*tau),Math.max(2,4*fade));ctx.fill();}
      }
    }
  }else{
    const color=v.visual==='lux_w'?BLUE:GOLD;
    ctx.globalAlpha=fade*.24;ctx.fillStyle=color;circle(ctx,r);ctx.fill();ctx.clip();
    ctx.globalAlpha=fade;ctx.strokeStyle=color;ctx.lineWidth=2.5;circle(ctx,r*(.22+.76*t));ctx.stroke();
    ctx.strokeStyle=WHITE;ctx.lineWidth=1.5;circle(ctx,r*(.2+.68*t));ctx.stroke();
    petal(ctx,r*(.18+.72*t),t*1.3,color,v.visual==='lux_e'?12:6);
    ctx.fillStyle=WHITE;diamond(ctx,0,0,Math.max(2,r*.23*fade));ctx.fill();
  }
  ctx.restore();return true;
}
export function drawLuxMark(ctx:CanvasRenderingContext2D,x:number,y:number,r:number):void{
  ctx.save();ctx.translate(x,y);ctx.strokeStyle=GOLD;ctx.lineWidth=1.8;ctx.setLineDash([6,4]);ctx.beginPath();ctx.ellipse(0,3,r+7,r*.48,0,0,tau);ctx.stroke();ctx.setLineDash([]);
  ctx.fillStyle=WHITE;diamond(ctx,0,-5,5);ctx.fill();ctx.strokeStyle=DARK;ctx.stroke();ctx.restore();
}
