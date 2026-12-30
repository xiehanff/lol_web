import {instantQVisualLine} from './instantQVisualLine';
import {softDisc} from './skillVisualField';
import type {GameRenderer,ActiveVfx} from './renderer';
import type {SnapshotProjectile,SnapshotZone,SkillGeometry} from './protocol';

const tau=Math.PI*2, crimson='#e85a83',light='#ffc1d2',dark='#51152b';
const clamp=(n:number)=>Math.max(0,Math.min(1,n));
function ring(g:CanvasRenderingContext2D,r:number,color:string,width=2,start=0,end=tau){
  g.strokeStyle=color;g.lineWidth=width;g.beginPath();g.arc(0,0,r,start,end);g.stroke();
}
function disk(g:CanvasRenderingContext2D,r:number,color:string){
  g.fillStyle=color;g.beginPath();g.arc(0,0,r,0,tau);g.fill();
}
function feather(g:CanvasRenderingContext2D,x:number,y:number,a:number,size:number){
  g.save();g.translate(x,y);g.rotate(a);g.fillStyle=crimson;
  g.beginPath();g.moveTo(-size,0);g.lineTo(size*.3,-size*.35);g.lineTo(size,0);g.lineTo(size*.15,size*.24);g.closePath();g.fill();
  g.fillStyle=light;g.fillRect(-size*.5,0,size*1.1,1);g.restore();
}
function eye(g:CanvasRenderingContext2D,r:number,pulse:number){
  const w=r*.45,h=r*.16*(.85+pulse*.15);
  g.fillStyle=dark;g.beginPath();g.moveTo(-w,0);g.quadraticCurveTo(0,-h*2,w,0);g.quadraticCurveTo(0,h*2,-w,0);g.fill();
  g.strokeStyle=crimson;g.stroke();disk(g,h*.75,crimson);disk(g,h*.35,light);
}
/** Use only the actual zone coordinates/radius. W countdown and R duration
 * derive from the authority, ornamental raven feathers remain inside rings. */
export function drawSwainV2Zone(owner:GameRenderer,g:CanvasRenderingContext2D,z:SnapshotZone):boolean{
  if(!['swain_w','swain_w_vision','swain_r'].includes(z.visual))return false;
  const r=z.radius,t=clamp(z.remaining/z.duration),clock=owner.animClock;
  g.save();g.translate(z.x,z.y);
  softDisc(g,0,0,r,crimson,.20);

  if(z.visual==='swain_r'){
    for(let i=0;i<12;i++){const a=clock*1.3+i*tau/12,k=.56+.26*Math.sin(clock*2+i);feather(g,Math.cos(a)*r*k,Math.sin(a)*r*k,a+Math.PI,6);}
    // Uneven inward wisps, not an outline of the damage radius.
    g.strokeStyle='rgba(232,90,131,.32)';g.lineWidth=1.6;
    for(let i=0;i<6;i++){const a=clock*.85+i*tau/6,k=.24+.42*(.5+.5*Math.sin(clock+i*1.7));
      const x=Math.cos(a)*r*k,y=Math.sin(a)*r*k;g.beginPath();g.moveTo(x,y);g.quadraticCurveTo(x-Math.sin(a)*14,y+Math.cos(a)*14,x*.76,y*.76);g.stroke();}
  }else if(z.visual==='swain_w'){
    ring(g,r*(.2+.60*t),'#f395ae',2.5);eye(g,r,1-t);
    for(let i=0;i<8;i++){const a=i*tau/8;feather(g,Math.cos(a)*r*.82,Math.sin(a)*r*.82,a+Math.PI,5);}
  }else{g.globalAlpha=.5;eye(g,r,.3);g.globalAlpha=1;}

  g.restore();return true;
}
/** Claw is aligned to the renderer's existing projectile transform. */
export function drawSwainV2Projectile(g:CanvasRenderingContext2D,p:SnapshotProjectile):boolean{
  if(p.visual!=='swain_e_out'&&p.visual!=='swain_r_e_out'&&p.visual!=='swain_e_return')return false;
  const r=Math.max(2,p.radius),returning=p.visual==='swain_e_return';
  g.save();disk(g,r*.9,returning?'#a4214d':'#702139');
  g.fillStyle=dark;g.beginPath();g.moveTo(-r*2.6,0);g.lineTo(-r*.25,-r*.75);g.lineTo(-r*.25,r*.75);g.closePath();g.fill();
  for(let i=-2;i<=2;i++){const a=i*.25,xx=Math.cos(a)*r,yy=Math.sin(a)*r*1.65;g.strokeStyle=i%2?light:crimson;g.lineWidth=r*.17;g.beginPath();g.moveTo(-r*.4,i*r*.16);g.quadraticCurveTo(xx*.75,yy*1.25,xx,yy*.8);g.stroke();}
  g.restore();return true;
}
/** Distinct, bounded visual treatment of actual Swain authority events. */
export function drawSwainV2Burst(g:CanvasRenderingContext2D,v:ActiveVfx,progress:number):boolean{
  if(!v.visual?.startsWith('swain_')||v.telegraph)return false;
  const p=clamp(progress),fade=1-p,r=Math.max(1,v.radius);
  g.save();g.translate(v.x,v.y);g.globalAlpha=fade;
  if(v.kind==='hero_line'){
    const line=instantQVisualLine(v);
    const dx=line?.dx??(v.x2??v.x)-v.x,dy=line?.dy??(v.y2??v.y)-v.y,len=line?.length??Math.hypot(dx,dy);
    if(line)g.translate(line.start.x-v.x,line.start.y-v.y);
    if(len>0){
      g.rotate(Math.atan2(dy,dx));
      if(v.visual==='swain_q'||v.visual==='swain_r_q'){
        // Five separately confirmed rays: dark crimson charge, angular
        // ruby lightning filament and fading sparks, not corridor ribbons.
        const n=9,amplitude=Math.min(8,r*.42),seed=dx*.031+dy*.043;
        const points=Array.from({length:n+1},(_,i)=>[len*i/n,
          i===0||i===n?0:Math.sin(seed+i*2.17)*amplitude*Math.sin(i*Math.PI/n)] as const);
        const path=()=>{g.beginPath();g.moveTo(...points[0]);for(const pt of points.slice(1))g.lineTo(...pt);};
        g.lineCap='round';g.lineJoin='round';
        for(const [width,color] of [[Math.min(15,r*.85),'rgba(122,9,38,.36)'],[Math.min(8,r*.45),'#ac1a42'],[Math.min(4,r*.23),'#f0576d'],[1.5,'#ffd0bd']] as const){
          path();g.strokeStyle=color;g.lineWidth=width;g.stroke();
        }
        for(let i=2;i<n-1;i+=3){
          const [x,y]=points[i],sign=Math.sin(seed+i*3.7)>0?1:-1;
          g.strokeStyle='rgba(244,76,101,.72)';g.lineWidth=1.2;
          g.beginPath();g.moveTo(x,y);g.lineTo(x+len*.045,y+sign*amplitude*1.1);g.lineTo(x+len*.085,y+sign*amplitude*.65);g.stroke();
        }
        softDisc(g,0,0,Math.min(9,r*.65),'#ef5973',.32);
      }else{
        g.strokeStyle=dark;g.lineWidth=r*2;g.beginPath();g.moveTo(0,0);g.lineTo(len,0);g.stroke();
        g.strokeStyle=crimson;g.lineWidth=r*.75;g.beginPath();g.moveTo(0,0);
        for(let i=1;i<7;i++)g.lineTo(len*i/7,(i%2?1:-1)*r*.55);
        g.lineTo(len,0);g.stroke();g.strokeStyle=light;g.lineWidth=2;g.beginPath();g.moveTo(0,0);g.lineTo(len,0);g.stroke();
        if(v.visual==='swain_e')for(let i=0;i<5;i++)feather(g,len*(i+.25)/5,0,Math.PI,Math.min(r*.6,6));
      }
    }
  }else{
    softDisc(g,0,0,r,crimson,.25);if(v.visual!=='swain_r')ring(g,r*(.2+.70*p),light,3);
    const n=v.visual==='swain_p'?6:12;
    for(let i=0;i<n;i++){const a=i*tau/n+p*.5,d=r*(v.visual==='swain_p'?.9-.7*p:.24+.62*p);feather(g,Math.cos(a)*d,Math.sin(a)*d,a+(v.visual==='swain_p'?Math.PI:0),Math.min(8,r*.11));}
  }
  g.restore();return true;
}
/** Decorative preview matching geometry from server, no hardcoded range. */
export function drawSwainV2Aim(g:CanvasRenderingContext2D,skill:string,geo:SkillGeometry,x:number,y:number,angle:number,landing?:{x:number;y:number}):boolean{
  const r=geo.range;if(!(r>0))return false;
  g.save();g.translate(x,y);g.strokeStyle=crimson;g.lineWidth=2;
  if(skill==='Q'&&geo.kind==='cone'){
    const half=geo.halfAngle??0;
    g.rotate(angle);g.fillStyle='rgba(158,37,78,.11)';g.beginPath();g.moveTo(0,0);g.arc(0,0,r,-half,half);g.closePath();g.fill();g.stroke();
    for(let i=0;i<5;i++){const a=(i/4*2-1)*half;g.strokeStyle=i===2?light:crimson;g.beginPath();g.moveTo(0,0);g.lineTo(Math.cos(a)*r,Math.sin(a)*r);g.stroke();}
  }else if(skill==='E'&&geo.kind==='line'){
    const w=geo.corridorRadius??0;g.rotate(angle);g.fillStyle='rgba(158,37,78,.12)';g.fillRect(0,-w,r,w*2);g.strokeRect(0,-w,r,w*2);
    for(let i=1;i<=6;i++){const a=r*i/7;g.strokeStyle=light;g.beginPath();g.moveTo(a,-w*.5);g.lineTo(a+6,0);g.lineTo(a,w*.5);g.stroke();}
  }else if(skill==='W'&&geo.kind==='ground'&&landing){
    ring(g,r,crimson,1.2);g.translate(landing.x-x,landing.y-y);const radius=geo.radius??0;disk(g,radius,'rgba(139,27,62,.1)');ring(g,radius,light,2);eye(g,radius,.5);
  }else if((skill==='R'||skill==='E')&&geo.kind==='area'){
    disk(g,r,'rgba(139,27,62,.08)');ring(g,r,crimson,2);for(let i=0;i<8;i++){const a=i*tau/8;feather(g,Math.cos(a)*(r-7),Math.sin(a)*(r-7),a,5);}
  }else{g.restore();return false;}
  g.restore();return true;
}
