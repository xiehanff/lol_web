import {muzzleArtLead} from '../../server/src/projectilePlane';
import {rapidFireDrop} from './rapidFireDropArt';
import {softDisc} from './skillVisualField';
import {muzzleAnchor} from './projectileMuzzle';
import {directionOf} from './heroArtFrames';
import {rapidFireMuzzle} from './rapidFireMuzzles';
import {fxTheme} from './skillFxTheme';
import type {SnapshotPlayer,SnapshotProjectile} from './protocol';
import type {ActiveVfx,InterpPos} from './renderer';

const {core:cyan,edge:pale}=fxTheme('lucian'),deep='#168a98',tau=Math.PI*2;
type Point={x:number;y:number};
function spark(ctx:CanvasRenderingContext2D,x:number,y:number,r:number,color=pale){
  ctx.fillStyle=color;ctx.beginPath();ctx.moveTo(x+r,y);ctx.lineTo(x,y-r);ctx.lineTo(x-r,y);ctx.lineTo(x,y+r);ctx.closePath();ctx.fill();
}

/** Q is a targeted piercing beam, not a free-aim missile. The target
 * and every downstream champion share the authority chest axis. Shift
 * the beam's start only along this axis; render its actual muzzle as a
 * compact ignition glow instead of diagonalizing the entire beam. */
export function lucianQVisualLine(v:Pick<ActiveVfx,'x'|'y'|'x2'|'y2'>):{start:Point;end:Point;muzzle:Point;muzzles:Point[]}|undefined{
  const x2=v.x2??v.x,y2=v.y2??v.y,dx=x2-v.x,dy=y2-v.y,length=Math.hypot(dx,dy);
  if(length<1)return;
  const angle=Math.atan2(dy,dx),dir=directionOf(angle);
  const tips=[muzzleAnchor('lucian',dx,dy,'lucian_q',false,'lucian_q')];
  const muzzles=tips.map(a=>({x:v.x+a.x,y:v.y+a.y}));
  const muzzle={x:muzzles.reduce((sum,p)=>sum+p.x,0)/muzzles.length,y:muzzles.reduce((sum,p)=>sum+p.y,0)/muzzles.length},base={x:v.x,y:v.y-40};
  const ux=dx/length,uy=dy/length,along=Math.max(0,Math.min(length-1,(muzzle.x-base.x)*ux+(muzzle.y-base.y)*uy));
  return {start:{x:base.x+ux*along,y:base.y+uy*along},end:{x:x2,y:y2-40},muzzle,muzzles};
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
      const hands={down:[[100,146],[220,147]],right:[[110,138],[218,138]],up:[[100,139],[220,139]],left:[[98,139],[198,139]]};
      const [x,y]=hands[directionOf(angle)][hand];
      const a=p.anim==='attack'?muzzleAnchor('lucian',Math.cos(angle),Math.sin(angle),'shot_'+hand,true,'lucian_p'):{x:(x/320-.5)*92,y:(y/320-.91)*92+4};
      ctx.globalAlpha=.6+.2*Math.sin(clock*8);spark(ctx,a.x,a.y,4,cyan);spark(ctx,a.x,a.y,1.8);
    }
  }
  if(p.skills.W.active){
    ctx.rotate(p.facing);ctx.globalAlpha=.45;
    for(let i=0;i<3;i++){const t=(clock*2+i*.31)%1;spark(ctx,-18-t*28,-34+i*9,2.5*(1-t)+1,cyan);}
  }
  ctx.restore();
}

function drawLucianRain(ctx:CanvasRenderingContext2D,p:SnapshotProjectile):void{
  // Visual size is intentionally independent of the much wider damage corridor.
  const r=Math.max(3.6,Math.min(5.6,p.radius*.23)),len=r*3.1;
  const parity=Number(p.id.split('_').at(-1))%2===1?-1:1;
  const launch=p.launch,angle=launch?.facing??Math.atan2(p.vy,p.vx),a=muzzleAnchor('lucian',Math.cos(angle),Math.sin(angle),p.id,true,'lucian_r');
  const lead=(launch?.aimDistance??Infinity)<80?0:muzzleArtLead('lucian_r',angle,angle,launch?.aimDistance,Number(p.id.split('_').at(-1))%2);
  const distance=launch?p.visualHeight===undefined?Math.hypot(p.x-launch.x-a.x,p.y-launch.y-a.y):Math.max(0,Math.hypot(p.x-launch.x,p.y-launch.y+p.visualHeight)-lead):Infinity;
  ctx.save();
  rapidFireDrop(ctx,0,0,len,r,'#30eff4','#e8ffff');
  // Four staggered, compact drops fill the gaps between the real bullets.
  // Never draw the wake behind the original gun muzzle on the first frames.
  for(let i=1;i<=4;i++){
    const lag=Math.min(13,len)*(1.5*i+.22),side=(i%2===1?parity:-parity)*r*(1.45+(i%3)*.32);
    if(distance<lag)continue;
    ctx.globalAlpha=.96-i*.10;
    rapidFireDrop(ctx,-lag,side,len*(.82-i*.075),r*(.85-i*.047),'#17c6d9',i%2===0?'#dcffff':'#75fbff');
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
    rapidFireDrop(ctx,0,0,len,r*.65,cyan,pale,true);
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
      // The muzzle can flash, but never connect to the beam with a bent line.
      ctx.save();ctx.globalAlpha=1-t;for(const muzzle of line.muzzles)spark(ctx,muzzle.x,muzzle.y,3.8,cyan);ctx.restore();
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
