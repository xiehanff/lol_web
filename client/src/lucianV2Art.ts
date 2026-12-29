import {softDisc} from './skillVisualField';
import {muzzleAnchor} from './projectileMuzzle';
import {fxTheme} from './skillFxTheme';
import type {SnapshotPlayer,SnapshotProjectile} from './protocol';
import type {ActiveVfx,InterpPos} from './renderer';

const {core:cyan,edge:pale}=fxTheme('lucian'),deep='#168a98',tau=Math.PI*2;
type Point={x:number;y:number};
function spark(ctx:CanvasRenderingContext2D,x:number,y:number,r:number,color=pale){
  ctx.fillStyle=color;ctx.beginPath();ctx.moveTo(x+r,y);ctx.lineTo(x,y-r);ctx.lineTo(x-r,y);ctx.lineTo(x,y+r);ctx.closePath();ctx.fill();
}

/** The simulation sends a line from the feet for collision. Project only its
 * visual endpoints, using the authored cast-Q pose and a chest-height end. */
export function lucianQVisualLine(v:Pick<ActiveVfx,'x'|'y'|'x2'|'y2'>):{start:Point;end:Point}|undefined{
  const x2=v.x2??v.x,y2=v.y2??v.y,dx=x2-v.x,dy=y2-v.y;
  if(Math.hypot(dx,dy)<1)return;
  const anchor=muzzleAnchor('lucian',dx,dy,'lucian_q',false,'lucian_q');
  return {start:{x:v.x+anchor.x,y:v.y+anchor.y},end:{x:x2,y:y2-40}};
}

export function drawLucianV2Aura(ctx:CanvasRenderingContext2D,p:SnapshotPlayer,ip:InterpPos,clock:number){
  if(p.championId!=='lucian'||!p.alive||(!p.skills.passiveActive&&!p.skills.W.active&&!p.skills.R.active))return;
  ctx.save();ctx.translate(ip.x,ip.y-ip.z);
  const angle=p.skills.R.active?p.skills.R.aimAngle??p.facing:p.facing;
  if(p.skills.R.active){
    // Brief muzzle flashes only: no giant cone or sustained beam.
    const hand=Math.floor(clock*24)%2,flash=muzzleAnchor('lucian',Math.cos(angle),Math.sin(angle),'shot_'+hand,true,'lucian_r');
    ctx.globalAlpha=.55+.3*Math.sin(clock*48)**2;spark(ctx,flash.x,flash.y,3.5,cyan);spark(ctx,flash.x,flash.y,1.6);
  }else if(p.skills.passiveActive){
    for(const hand of [0,1]){
      const a=muzzleAnchor('lucian',Math.cos(angle),Math.sin(angle),'shot_'+hand,true,'lucian_p');
      ctx.globalAlpha=.6+.2*Math.sin(clock*8);spark(ctx,a.x,a.y,4,cyan);spark(ctx,a.x,a.y,1.8);
    }
  }
  if(p.skills.W.active){
    ctx.rotate(p.facing);ctx.globalAlpha=.45;
    for(let i=0;i<3;i++){const t=(clock*2+i*.31)%1;spark(ctx,-18-t*28,-34+i*9,2.5*(1-t)+1,cyan);}
  }
  ctx.restore();
}

/** Small, forward-pointing drop with a smooth body and tapered tail.
 * Extra droplets are decorative only, never extra projectiles/hits. */
function drop(ctx:CanvasRenderingContext2D,x:number,y:number,len:number,r:number,highlight:boolean){
  ctx.beginPath();ctx.moveTo(x-len,y);
  // A compact faceted teardrop suits the pixel sprites and avoids per-bullet curve tessellation.
  ctx.lineTo(x-r*1.4,y-r*.75);ctx.lineTo(x-r*.12,y-r);
  ctx.lineTo(x+r*.82,y-r*.68);ctx.lineTo(x+r*1.35,y);
  ctx.lineTo(x+r*.82,y+r*.68);ctx.lineTo(x-r*.12,y+r);
  ctx.lineTo(x-r*1.4,y+r*.75);
  ctx.closePath();ctx.fillStyle=highlight?cyan:deep;ctx.fill();
  if(highlight){ctx.beginPath();ctx.ellipse(x,y,r*.66,r*.48,0,0,tau);ctx.fillStyle=pale;ctx.fill();}
}
function drawLucianRain(ctx:CanvasRenderingContext2D,p:SnapshotProjectile):void{
  // Visual size is intentionally independent of the much wider damage corridor.
  const r=Math.max(2.2,Math.min(3.8,p.radius*.14)),len=r*3.5;
  const parity=Number(p.id.split('_').at(-1))%2===1?-1:1;
  const launch=p.launch,angle=launch?.facing??Math.atan2(p.vy,p.vx),a=muzzleAnchor('lucian',Math.cos(angle),Math.sin(angle),p.id,true,'lucian_r');
  const distance=launch?Math.max(0,(p.x-launch.x-a.x)*Math.cos(angle)+(p.y-launch.y-a.y)*Math.sin(angle)):Infinity;
  ctx.save();
  drop(ctx,0,0,len,r,true);
  // Four staggered, compact drops fill the gaps between the real bullets.
  // Never draw the wake behind the original gun muzzle on the first frames.
  for(let i=1;i<=4;i++){
    const lag=len*(1.5*i+.22),side=(i%2===1?parity:-parity)*r*(1.45+(i%3)*.32);
    if(distance<lag)continue;
    ctx.globalAlpha=.82-i*.11;
    drop(ctx,-lag,side,len*(.82-i*.075),r*(.78-i*.06),i%2===0);
  }
  ctx.restore();
}
export function drawLucianV2Projectile(ctx:CanvasRenderingContext2D,p:SnapshotProjectile,clock:number):boolean{
  const v=p.visual??'';if(!v.startsWith('lucian_'))return false;
  if(v==='lucian_r'){drawLucianRain(ctx,p);return true;}
  const r=Math.max(2,p.radius),len=r*2.7;
  ctx.save();
  if(v==='lucian_w'){
    ctx.strokeStyle='rgba(54,203,208,.50)';ctx.lineWidth=r*.48;ctx.beginPath();ctx.moveTo(-len,0);ctx.lineTo(0,0);ctx.stroke();
    ctx.fillStyle=deep;ctx.beginPath();ctx.moveTo(r,0);ctx.lineTo(0,-r);ctx.lineTo(-r,0);ctx.lineTo(0,r);ctx.closePath();ctx.fill();spark(ctx,0,0,r*.72);
  }else{
    drop(ctx,0,0,len,r*.65,true);
  }
  for(let i=0;i<2;i++){const t=(clock*5+i*.5)%1;ctx.globalAlpha=(1-t)*.5;spark(ctx,-r*(1+t*2),Math.sin(i*2.3)*r*.45,Math.max(.7,r*.15),cyan);}
  ctx.restore();return true;
}
export function drawLucianV2Burst(ctx:CanvasRenderingContext2D,v:ActiveVfx,t:number):boolean{
  if(v.visual!=='lucian_q'&&v.visual!=='lucian_w')return false;
  if(v.visual==='lucian_q'&&v.kind!=='hero_line'||v.visual==='lucian_w'&&v.kind!=='hero_area')return false;
  const r=v.radius;ctx.save();ctx.globalAlpha=1-t;
  if(v.visual==='lucian_q'){
    const line=lucianQVisualLine(v);
    if(line){
      const dx=line.end.x-line.start.x,dy=line.end.y-line.start.y,l=Math.hypot(dx,dy);
      ctx.translate(line.start.x,line.start.y);ctx.rotate(Math.atan2(dy,dx));
      ctx.strokeStyle=cyan;ctx.lineWidth=Math.max(2,r*.65);ctx.beginPath();ctx.moveTo(0,0);ctx.lineTo(l,0);ctx.stroke();
      ctx.strokeStyle=pale;ctx.lineWidth=Math.max(1,r*.20);ctx.stroke();
      spark(ctx,0,0,3.8,cyan);
    }
  }else{
    ctx.translate(v.x,v.y);softDisc(ctx,0,0,r,cyan,.22);
    for(let i=0;i<8;i++){const a=i*tau/8,dist=r*(.3+.65*t);spark(ctx,Math.cos(a)*dist,Math.sin(a)*dist,2+3*(1-t),cyan);}
    ctx.rotate(t*.3);spark(ctx,0,0,r*.36*(1-t)+3,pale);
  }
  ctx.restore();return true;
}
export function drawLucianV2Aim(ctx:CanvasRenderingContext2D,p:Point,angle:number,len:number,half:number,requested?:number){
  ctx.save();ctx.translate(p.x,p.y);ctx.rotate(angle);ctx.fillStyle='rgba(54,203,208,.12)';ctx.fillRect(0,-half,len,half*2);
  ctx.strokeStyle=cyan;ctx.lineWidth=1.7;ctx.strokeRect(0,-half,len,half*2);
  for(let x=16;x<len;x+=24){ctx.beginPath();ctx.moveTo(x-7,-4);ctx.lineTo(x,0);ctx.lineTo(x-7,4);ctx.stroke();}
  if(requested!==undefined&&len<requested-.5){ctx.strokeStyle=pale;ctx.beginPath();ctx.moveTo(len,-half-4);ctx.lineTo(len,half+4);ctx.stroke();}
  ctx.restore();
}
