import {softDisc} from './skillVisualField';
import type {GameRenderer} from './renderer';
import type {SkillGeometry,SnapshotPlayer,SnapshotProjectile,SnapshotZone} from './protocol';

type Point=[number,number];
const ice='#aeeeff',shine='#f0fcff',deep='#24639b';
function face(ctx:CanvasRenderingContext2D,pts:Point[],fill:string|CanvasGradient){
  ctx.beginPath();ctx.moveTo(...pts[0]);for(const pt of pts.slice(1))ctx.lineTo(...pt);ctx.closePath();
  ctx.fillStyle=fill;ctx.fill();
}
function crystal(ctx:CanvasRenderingContext2D,x:number,y:number,w:number,h:number,lean=0){
  const top:Point=[x+lean,y-h],base:Point=[x+w*.1,y+h*.1];
  face(ctx,[[x-w,y],[x-w*.65,y-h*.38],top,[x+w*.75,y-h*.26],[x+w,y]],deep);
  face(ctx,[[x-w,y],[x-w*.65,y-h*.38],top,base],'#67b9e6');
  face(ctx,[top,base,[x+w*.75,y-h*.26]],'#c5f2ff');
  face(ctx,[top,[x-w*.65,y-h*.38],[x+w*.03,y-h*.3]],shine);
}

export function drawBraumProjectile(ctx:CanvasRenderingContext2D,p:SnapshotProjectile):boolean{
  const v=p.visual;if(v!=='braum_q'&&v!=='braum_r')return false;
  const r=Math.max(.5,p.radius);ctx.save();
  if(v==='braum_q'){
    const wake=ctx.createLinearGradient(-r*3.4,0,r*.25,0);
    wake.addColorStop(0,'rgba(74,179,247,0)');wake.addColorStop(.65,'rgba(86,198,255,.36)');wake.addColorStop(1,'rgba(204,249,255,.75)');
    face(ctx,[[-r*3.4,0],[-r*.66,-r*.78],[r*.25,-r*.62],[r*.25,r*.62],[-r*.66,r*.78]],wake);
    const tip:Point=[r,0],back:Point=[-r*.85,0],top:Point=[r*.03,-r*.87],bottom:Point=[r*.12,r*.76];
    face(ctx,[back,top,tip,bottom],'#2574b8');
    face(ctx,[back,top,tip,[r*.21,-r*.15]],'#d7f8ff');
    face(ctx,[back,[r*.21,-r*.15],tip,bottom],'#65bef0');
    face(ctx,[top,tip,[r*.21,-r*.15]],shine);
    ctx.globalAlpha=.75;
    for(let i=0;i<3;i++)crystal(ctx,-r*(1.25+i*.75),(i-1)*r*.44,r*.15,r*.25,-r*.16);
  }else{
    // Advancing glacier ridge. Ice teeth vary across the transverse width,
    // rather than drawing a hard rectangle around the damaging corridor.
    softDisc(ctx,-r*.3,0,r,ice,.23);
    for(let i=0;i<5;i++){
      const t=(i-2)/2;
      ctx.save();ctx.translate(-r*.22-r*.32*Math.abs(t),t*r*.71);
      // Ice rises vertically in screen space even during vertical casts.
      ctx.rotate(-Math.atan2(p.vy,p.vx));
      crystal(ctx,0,0,r*.21,r*(.43+.24*(1-Math.abs(t))),r*.1);ctx.restore();
    }
    face(ctx,[[-r*.85,-r*.38],[r*.78,0],[-r*.95,r*.4],[r*.12,0]],'rgba(204,247,255,.81)');
  }
  ctx.restore();return true;
}
export function drawBraumZone(_owner:GameRenderer,ctx:CanvasRenderingContext2D,z:SnapshotZone):boolean{
  if(z.visual!=='braum_r_fissure')return false;
  const {x,y,radius:r}=z;if(r<=0)return true;
  const life=z.duration>0?Math.max(0,Math.min(1,z.remaining/z.duration)):0;
  ctx.save();ctx.translate(x,y);ctx.globalAlpha=Math.sqrt(life)*.7;
  softDisc(ctx,0,0,r*.9,ice,.4);
  // Fixed per-world-position crystals: a fissure should not spin or shimmer
  // when redisplayed and neighboring segments must not read as circles.
  const phase=Math.sin(x*12.9898+y*78.233)*Math.PI;
  for(let i=0;i<4;i++){
    const a=phase+i*2.39996,d=r*(.22+i*.1);
    crystal(ctx,Math.cos(a)*d,Math.sin(a)*d,r*.095,r*(.18+.07*(i%2)),Math.cos(a)*r*.08);
  }
  ctx.restore();return true;
}

/** The collision segment is unchanged. The visible glacial plane rises
 * upward in screen space and projects ahead of it, clear of the held shield. */
export function drawBraumShieldPlane(ctx:CanvasRenderingContext2D,x:number,y:number,angle:number,g:SkillGeometry,active:boolean,clock=0){
  const off=g.shieldOffset,half=g.shieldHalfWidth;if(off===undefined||half===undefined||half<=0)return;
  ctx.save();ctx.translate(x,y);ctx.rotate(angle);
  if(!active){
    ctx.fillStyle='rgba(121,221,250,.12)';ctx.fillRect(off-3,-half,6,half*2);
    ctx.strokeStyle=ice;ctx.lineWidth=2;ctx.setLineDash([5,4]);
    ctx.beginPath();ctx.moveTo(off,-half);ctx.lineTo(off,half);ctx.stroke();ctx.restore();return;
  }
  const depth=Math.min(35,half*.62);
  // In local coordinates, a real vertical screen lift is inverse-rotated.
  const liftX=-Math.sin(angle)*24,liftY=-Math.cos(angle)*24;
  const forward=8+Math.abs(Math.cos(angle))*24;
  const lower=(t:number):Point=>[off+5+depth*.36*(1-t*t),half*t];
  const upper=(t:number):Point=>[lower(t)[0]+forward+liftX+depth*.22*(1-t*t),lower(t)[1]+liftY];
  const gradient=ctx.createLinearGradient(off,-half,off+depth,half);
  gradient.addColorStop(0,'rgba(92,204,255,.25)');gradient.addColorStop(.48,'rgba(33,134,238,.58)');gradient.addColorStop(1,'rgba(151,230,255,.7)');
  for(let i=0;i<6;i++){
    const a=-1+i/3,b=a+1/3;
    face(ctx,[lower(a),lower(b),upper(b),upper(a)],gradient);
    if(i%2===0)face(ctx,[lower(a),upper(a),upper(b)],'rgba(172,228,255,.13)');
    const u=upper(a),v=upper(b);
    ctx.strokeStyle='rgba(181,240,255,.75)';ctx.lineWidth=2;ctx.lineCap='round';
    ctx.beginPath();ctx.moveTo(...u);ctx.lineTo(...v);ctx.stroke();
  }
  // Forward energy crest and tiny frost motes; no body-centred hitbox frame.
  for(let i=0;i<7;i++){
    const t=-.9+i*.3,base=lower(t);
    const rise=.27+.62*((clock*.65+i*.173)%1+1)%1;
    const px=base[0]+(upper(t)[0]-base[0])*rise,py=base[1]+liftY*rise;
    ctx.fillStyle='rgba(215,250,255,.82)';ctx.fillRect(px-1,py-1,2,2);
  }
  ctx.restore();
}
export function drawBraumAura(ctx:CanvasRenderingContext2D,p:SnapshotPlayer,x:number,y:number,clock:number){
  if(p.championId!=='braum'||!p.alive)return;
  const e=p.skills.E;
  if(e.active&&e.geometry&&e.aimAngle!==undefined)drawBraumShieldPlane(ctx,x,y,e.aimAngle,e.geometry,true,clock);
}
export function drawBraumStackBadge(ctx:CanvasRenderingContext2D,x:number,y:number,stacks:number|undefined,maxStacks=4){
  if(!stacks)return;
  const total=Math.max(1,Math.floor(maxStacks)),n=Math.max(0,Math.min(total,Math.floor(stacks)));
  ctx.save();ctx.translate(x,y);
  ctx.fillStyle='rgba(8,22,40,.82)';ctx.fillRect(-(total*8+4)/2,-6,total*8+4,12);
  for(let i=0;i<total;i++){
    const cx=(i-(total-1)/2)*8;
    face(ctx,[[cx,-5],[cx+3,0],[cx,5],[cx-3,0]],i<n?'#8de2ff':'#29435e');
    if(i<n){ctx.fillStyle=shine;ctx.fillRect(cx-1,-2,2,4);}
  }
  ctx.restore();
}
