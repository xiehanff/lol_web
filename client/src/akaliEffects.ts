import type {SnapshotPlayer,SnapshotZone,Team} from './protocol';

type Position={x:number;y:number};
export interface RingViewer{playerId?:string|null;team?:Team}
const tau=Math.PI*2;

function arc(ctx:CanvasRenderingContext2D,x:number,y:number,r:number,start=0,end=tau){
  ctx.beginPath();ctx.arc(x,y,r,start,end);
}
function marker(ctx:CanvasRenderingContext2D,x:number,y:number,angle:number){
  ctx.save();ctx.translate(x,y);ctx.rotate(angle);
  ctx.beginPath();ctx.moveTo(-8,-4);ctx.lineTo(-2,0);ctx.lineTo(-8,4);
  ctx.stroke();ctx.restore();
}

/** An exit boundary, not an AoE: exact zone radius. Only Akali herself sees the
 * bright outward exit chevrons; allies and enemies see a subtle boundary ring. */
export function drawAkaliRing(ctx:CanvasRenderingContext2D,z:SnapshotZone,clock:number,viewer?:RingViewer):boolean{
  if(z.visual!=='akali_ring')return false;
  const {x,y,radius:r}=z;
  if(r<=0)return true;
  const t=z.duration>0?Math.max(0,Math.min(1,z.remaining/z.duration)):0;
  const own=!viewer||viewer.playerId===undefined||viewer.playerId===z.ownerId;
  ctx.save();
  if(own){
    arc(ctx,x,y,r);ctx.fillStyle='rgba(44,104,76,.12)';ctx.fill();
    const band=Math.min(9,r*.16);
    arc(ctx,x,y,r-band*.5);ctx.strokeStyle='rgba(89,224,147,.22)';ctx.lineWidth=band;ctx.stroke();
    arc(ctx,x,y,r);ctx.strokeStyle='#16392d';ctx.lineWidth=4;ctx.stroke();
    arc(ctx,x,y,r);ctx.strokeStyle='#84e4a9';ctx.lineWidth=1.5;ctx.stroke();
    // Small animated directional marks stay inside the physical boundary.
    ctx.strokeStyle='#d5ffe3';ctx.lineWidth=2;
    const count=8,shift=Math.sin(clock*5)*2;
    for(let i=0;i<count;i++){
      const a=i*tau/count,radius=Math.max(0,r-5+shift);
      marker(ctx,x+Math.cos(a)*radius,y+Math.sin(a)*radius,a);
    }
    if(t>0){
      arc(ctx,x,y,r,-Math.PI/2,-Math.PI/2+tau*t);
      ctx.lineWidth=3;ctx.strokeStyle='#e3ffd0';ctx.stroke();
    }
  }else{
    const enemy=viewer.team!==undefined&&z.team!==viewer.team;
    ctx.setLineDash([8,6]);
    arc(ctx,x,y,r);ctx.strokeStyle=enemy?'rgba(248,138,138,.68)':'rgba(132,228,169,.48)';ctx.lineWidth=1.5;ctx.stroke();
    ctx.setLineDash([]);
    if(t>0){
      arc(ctx,x,y,r,-Math.PI/2,-Math.PI/2+tau*t);
      ctx.lineWidth=2;ctx.strokeStyle=enemy?'rgba(255,180,180,.82)':'rgba(184,242,207,.70)';ctx.stroke();
    }
  }
  ctx.restore();return true;
}

/** Cosmetic status cue, not attack range. Only the server's armed flag
 * enables it. Uses interpolation so it stays attached during a dash. */
export function drawAkaliAura(ctx:CanvasRenderingContext2D,p:SnapshotPlayer,v:Position,clock:number):void{
  if(p.championId!=='akali'||!p.skills.passiveActive||!p.alive)return;
  const r=Math.max(1,p.radius)+3;
  ctx.save();
  const glow=ctx.createRadialGradient(v.x,v.y,r*.35,v.x,v.y,r+8);
  glow.addColorStop(0,'rgba(109,255,170,.30)');glow.addColorStop(1,'rgba(69,210,120,0)');
  arc(ctx,v.x,v.y,r+8);ctx.fillStyle=glow;ctx.fill();
  arc(ctx,v.x,v.y,r);ctx.strokeStyle='#143e2c';ctx.lineWidth=3;ctx.stroke();
  for(let i=0;i<2;i++){
    const a=clock*2.2+i*Math.PI;
    arc(ctx,v.x,v.y,r,a,a+Math.PI*.7);ctx.strokeStyle='#9fffbd';ctx.lineWidth=2;ctx.stroke();
    const x=v.x+Math.cos(a)*(r+2),y=v.y+Math.sin(a)*(r+2);
    ctx.fillStyle='#e0ffd9';ctx.fillRect(x-1.5,y-1.5,3,3);
  }
  ctx.restore();
}

/** The ready flash draws inward toward the empowered blades; a hit draws a
 * compact paired blade slash at the actual victim. Neither creates an AoE. */
export function drawAkaliBurst(
  ctx:CanvasRenderingContext2D,v:{visual?:string;x:number;y:number;radius:number},progress:number
):boolean{
  if(v.visual!=='akali_p_ready'&&v.visual!=='akali_p_hit')return false;
  const t=Math.max(0,Math.min(1,progress));
  const r=Math.min(v.radius,28);
  if(r<=0)return true;
  ctx.save();ctx.translate(v.x,v.y);
  ctx.globalAlpha=Math.min(1,(1-t)*1.8);
  if(v.visual==='akali_p_ready'){
    ctx.strokeStyle='#87f3b1';ctx.lineWidth=2;
    const d=r*(1-.65*t);
    for(let i=0;i<6;i++){
      const a=i*tau/6+t*.35;
      ctx.beginPath();ctx.moveTo(Math.cos(a)*d,Math.sin(a)*d);
      ctx.lineTo(Math.cos(a)*(d*.5),Math.sin(a)*(d*.5));ctx.stroke();
    }
    arc(ctx,0,0,r*(.9-.65*t));ctx.strokeStyle='#e3ffd4';ctx.stroke();
  }else{
    ctx.rotate(t*.6);
    for(let i=0;i<2;i++){
      ctx.rotate(Math.PI);
      arc(ctx,0,0,r*(.65+.3*t),-.9,.7);
      ctx.strokeStyle='#58d8a4';ctx.lineWidth=5;ctx.stroke();
      arc(ctx,0,0,r*(.65+.3*t),-.8,.55);
      ctx.strokeStyle='#e3ffd4';ctx.lineWidth=1.5;ctx.stroke();
    }
  }
  ctx.restore();return true;
}
