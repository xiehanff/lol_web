import {softDisc} from './skillVisualField';
import type {GameRenderer} from './renderer';
import type {SkillGeometry,SnapshotPlayer,SnapshotProjectile,SnapshotZone} from './protocol';

const ice='#8ce4ff',shine='#eefeff',dark='#284f69';
function polygon(ctx:CanvasRenderingContext2D,pts:[number,number][],fill:string,stroke?:string){
  ctx.beginPath();ctx.moveTo(...pts[0]);for(const pt of pts.slice(1))ctx.lineTo(...pt);ctx.closePath();
  ctx.fillStyle=fill;ctx.fill();if(stroke){ctx.strokeStyle=stroke;ctx.lineWidth=1.4;ctx.stroke();}
}
function shard(ctx:CanvasRenderingContext2D,x:number,y:number,w:number,h:number){
  polygon(ctx,[[x-w,y+h*.35],[x-w*.75,y-h*.22],[x+w*.28,y-h],[x+w,y-h*.1],[x+w*.64,y+h*.4]],dark,ice);
  polygon(ctx,[[x-w*.65,y+h*.2],[x+w*.28,y-h],[x+w*.18,y+h*.26]],shine);
  polygon(ctx,[[x+w*.28,y-h],[x+w,y-h*.1],[x+w*.64,y+h*.4],[x+w*.18,y+h*.26]],'#62b5d5');
}
export function drawBraumProjectile(ctx:CanvasRenderingContext2D,p:SnapshotProjectile):boolean{
  const v=p.visual;if(v!=='braum_q'&&v!=='braum_r')return false;
  const r=Math.max(.5,p.radius);ctx.save();
  if(v==='braum_q'){
    // A compact crystal bolt; the transverse silhouette matches its physical radius.
    polygon(ctx,[[-r*3,-r*.52],[-r*.7,-r*.83],[r*.3,-r],[r,0],[r*.3,r],[-r*.7,r*.83],[-r*3,r*.52]],'#4c92bb',ice);
    polygon(ctx,[[-r*1.5,-r*.33],[r*.36,-r*.75],[r,0],[r*.36,r*.22]],shine);
    ctx.fillStyle='#a8ecfa';ctx.fillRect(-r*4,-r*.12,r*2.5,r*.24);
    for(let i=0;i<3;i++)shard(ctx,-r*(1.5+i*.56),(i-1)*r*.36,r*.18,r*.24);
  }else{
    // Horizontal fracture with alternating ice teeth and no inflated hitbox.
    polygon(ctx,[[-r*1.5,-r*.68],[-r*.4,-r],[r*.65,-r*.58],[r,0],[r*.65,r*.58],[-r*.4,r],[-r*1.5,r*.68]],'#3b739a',ice);
    for(const [x,y,w,h] of [[-r*.8,r*.32,r*.28,r*.46],[0,-r*.05,r*.35,r*.75],[r*.6,r*.35,r*.26,r*.45]])shard(ctx,x,y,w,h);
    ctx.fillStyle=shine;ctx.fillRect(-r*1.4,-2,r*2.2,4);
  }
  ctx.restore();return true;
}

export function drawBraumZone(owner:GameRenderer,ctx:CanvasRenderingContext2D,z:SnapshotZone):boolean{
  if(z.visual!=='braum_r_fissure')return false;
  const {x,y,radius:r}=z;if(r<=0)return true;
  const ratio=z.duration>0?Math.max(0,Math.min(1,z.remaining/z.duration)):0;
  ctx.save();ctx.translate(x,y);
  // Adjacent server-authored circles form the fissure, fading only as their
  // individual slow zones actually expire.
  softDisc(ctx,0,0,r,ice,.25);ctx.beginPath();ctx.arc(0,0,r,0,Math.PI*2);ctx.clip();
  ctx.globalAlpha=.35+.55*ratio;
  for(let i=0;i<4;i++){
    const a=i*2.4+owner.animClock*.13,px=Math.cos(a)*r*.53,py=Math.sin(a)*r*.48;
    shard(ctx,px,py,Math.min(5,r*.13),Math.min(12,r*.24));
  }
  ctx.restore();return true;
}

/** Active shield artwork bends forward from the true collision segment.
 * Only the cosmetic crest is offset further; endpoints and preview retain
 * the authoritative offset/width and the cast-locked aim angle. */
export function drawBraumShieldPlane(ctx:CanvasRenderingContext2D,x:number,y:number,angle:number,g:SkillGeometry,active:boolean,clock=0){
  const off=g.shieldOffset,half=g.shieldHalfWidth;if(off===undefined||half===undefined||half<=0)return;
  ctx.save();ctx.translate(x,y);ctx.rotate(angle);
  if(!active){
    ctx.fillStyle='rgba(121,221,250,.12)';ctx.fillRect(off-3,-half,6,half*2);
    ctx.strokeStyle=ice;ctx.lineWidth=2;ctx.setLineDash([5,4]);
    ctx.beginPath();ctx.moveTo(off,-half);ctx.lineTo(off,half);ctx.stroke();ctx.setLineDash([]);ctx.restore();return;
  }
  const depth=Math.min(23,half*.38),bulge=off+depth;
  // The rear edge is the intercept axis; the curved front gives the shield
  // separation from the carried physical shield without moving gameplay.
  const field=ctx.createLinearGradient(off,0,bulge,0);
  field.addColorStop(0,'rgba(33,117,207,.14)');
  field.addColorStop(.48,'rgba(43,148,240,.40)');
  field.addColorStop(1,'rgba(145,227,255,.64)');
  ctx.beginPath();ctx.moveTo(off,-half);
  ctx.quadraticCurveTo(bulge,-half*.62,bulge,0);
  ctx.quadraticCurveTo(bulge,half*.62,off,half);
  ctx.quadraticCurveTo(off+depth*.23,0,off,-half);
  ctx.closePath();ctx.fillStyle=field;ctx.fill();

  // Bright icy crest, tapering to the real contact endpoints. No range arc
  // around the champion; this is one visible directional light shield.
  ctx.lineCap='round';ctx.lineJoin='round';
  for(const [width,color] of [[11,'rgba(43,147,255,.19)'],[6,'rgba(68,182,255,.52)'],[2.5,'rgba(180,239,255,.94)']] as const){
    ctx.strokeStyle=color;ctx.lineWidth=width;
    ctx.beginPath();ctx.moveTo(off,-half);
    ctx.quadraticCurveTo(bulge,-half*.62,bulge,0);
    ctx.quadraticCurveTo(bulge,half*.62,off,half);ctx.stroke();
  }
  // Almost weightless crystalline facets and traveling blue motes; the
  // interior remains translucent so units and projectiles can be read.
  for(let i=0;i<5;i++){
    const a=(i-2)/2.6,sy=a*half,center=off+depth*(1-a*a)*.64;
    ctx.strokeStyle='rgba(160,227,255,.5)';ctx.lineWidth=1;
    const size=Math.min(7,half*.12);
    ctx.beginPath();ctx.moveTo(center-3,sy);ctx.lineTo(center+2,sy-size);ctx.lineTo(center+7,sy);
    ctx.lineTo(center+2,sy+size);ctx.closePath();ctx.stroke();
  }
  for(let i=0;i<6;i++){
    const t=((clock*.9+i/6)%1+1)%1,a=2*t-1;
    const sx=off+depth*(1-a*a)*(.55+.29*(i%2)),sy=a*half;
    const opacity=.25+.45*Math.sin(t*Math.PI);
    ctx.fillStyle='rgba(193,241,255,'+opacity+')';ctx.fillRect(sx-1.4,sy-1.4,2.8,2.8);
  }
  ctx.restore();
}
export function drawBraumAura(ctx:CanvasRenderingContext2D,p:SnapshotPlayer,x:number,y:number,clock:number){
  if(p.championId!=='braum'||!p.alive)return;
  const e=p.skills.E;
  if(e.active&&e.geometry&&e.aimAngle!==undefined){
    drawBraumShieldPlane(ctx,x,y,e.aimAngle,e.geometry,true,clock);
  }
}
/** Authoritative per-target P progression. Each shard is one stack; an empty
 * final slot is intentional until the next hit procs the server stun. */
export function drawBraumStackBadge(ctx:CanvasRenderingContext2D,x:number,y:number,stacks:number|undefined,maxStacks=4){
  if(!stacks)return;
  const total=Math.max(1,Math.floor(maxStacks));
  const n=Math.max(0,Math.min(total,Math.floor(stacks)));
  const w=total*8+4;
  ctx.save();ctx.translate(x,y);
  ctx.fillStyle='rgba(9,19,32,.92)';ctx.fillRect(-w/2,-7,w,14);
  ctx.strokeStyle='#8fc5da';ctx.lineWidth=1;ctx.strokeRect(-w/2,-7,w,14);
  for(let i=0;i<total;i++){
    const cx=(i-(total-1)/2)*8;
    polygon(ctx,[[cx, -4],[cx+3,0],[cx,4],[cx-3,0]],i<n?'#9ae5ff':'#203c55',i<n?shine:'#5f93a8');
    if(i<n){ctx.fillStyle=shine;ctx.fillRect(cx-1,-1,2,2);}
  }
  ctx.restore();
}
