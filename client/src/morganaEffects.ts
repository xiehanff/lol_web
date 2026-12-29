import type {GameRenderer,InterpPos} from './renderer';
import type {SnapshotPlayer,SnapshotProjectile,SnapshotZone} from './protocol';

function ring(ctx:CanvasRenderingContext2D,x:number,y:number,r:number,color:string,width=2){
  ctx.strokeStyle=color;ctx.lineWidth=width;ctx.beginPath();ctx.arc(x,y,r,0,Math.PI*2);ctx.stroke();
}

export function drawMorganaProjectile(ctx:CanvasRenderingContext2D,p:SnapshotProjectile):boolean{
  if(p.visual!=='morgana_q'&&p.visual!=='morgana_aa')return false;
  const r=Math.max(.5,p.radius),isRoot=p.visual==='morgana_q';
  ctx.save();
  ctx.fillStyle='rgba(123,46,167,.48)';
  ctx.beginPath();ctx.moveTo(-r*3.5,0);ctx.lineTo(-r*.65,-r*.8);ctx.lineTo(0,-r);
  ctx.arc(0,0,r,-Math.PI/2,Math.PI/2);ctx.lineTo(-r*.65,r*.8);ctx.closePath();ctx.fill();
  ctx.fillStyle='#402252';ctx.beginPath();ctx.arc(0,0,r*.9,0,Math.PI*2);ctx.fill();
  ring(ctx,0,0,Math.max(.1,r-.4),'#ad70e0',1.5);
  ctx.fillStyle='#c996ff';ctx.beginPath();ctx.ellipse(r*.15,0,r*.6,r*.32,0,0,Math.PI*2);ctx.fill();
  if(isRoot){
    ctx.strokeStyle='#eed0ff';ctx.lineWidth=2;ctx.beginPath();ctx.moveTo(-r*.8,-r*.57);ctx.lineTo(-r*.25,r*.57);ctx.lineTo(r*.42,-r*.57);ctx.stroke();
  }
  ctx.restore();return true;
}

export function drawMorganaZone(owner:GameRenderer,ctx:CanvasRenderingContext2D,z:SnapshotZone):boolean{
  if(z.visual!=='morgana_w'&&z.visual!=='morgana_r')return false;
  const r=z.radius;if(r<=0)return true;
  const center=z.ownerId?owner.interp.get(z.ownerId)??z:z;
  const {x,y}=z.visual==='morgana_r'?center:z;
  const clock=owner.animClock,t=z.duration>0?Math.max(0,Math.min(1,z.remaining/z.duration)):0;
  ctx.save();
  if(z.visual==='morgana_w'){
    ctx.fillStyle='rgba(42,16,62,.5)';ctx.beginPath();ctx.arc(x,y,r,0,Math.PI*2);ctx.fill();
    ring(ctx,x,y,r,'#c17ce3',2);
    ring(ctx,x,y,r*.92,'rgba(197,129,237,.44)',1.4);
    ctx.save();ctx.beginPath();ctx.arc(x,y,r,0,Math.PI*2);ctx.clip();
    for(let i=0;i<13;i++){
      const a=i*2.39996+clock*.18,d=r*(.17+.76*((i*7)%13)/13),px=x+Math.cos(a)*d,py=y+Math.sin(a)*d;
      ctx.fillStyle=i%2?'rgba(104,44,146,.28)':'rgba(153,73,179,.25)';
      ctx.beginPath();ctx.ellipse(px,py,r*.25,r*.14,a,0,Math.PI*2);ctx.fill();
      ctx.fillStyle='rgba(208,124,241,.65)';ctx.fillRect(px-1,py-Math.sin(clock*2+i)*5,3,3);
      ctx.strokeStyle='rgba(159,86,211,.35)';ctx.lineWidth=1.3;ctx.beginPath();ctx.moveTo(px,py);ctx.lineTo(x+Math.cos(a+.15)*d*.85,y+Math.sin(a+.15)*d*.85);ctx.stroke();
    }
    ctx.restore();
  }else{
    // Actual R break radius, with only server-confirmed, visible chain targets.
    ctx.fillStyle='rgba(88,36,110,.09)';ctx.beginPath();ctx.arc(x,y,r,0,Math.PI*2);ctx.fill();
    ctx.setLineDash([10,8]);ring(ctx,x,y,r,'#ba89de',2);ctx.setLineDash([]);
    for(const id of z.linkedTargetIds??[]){
      const target=owner.snapshot?.players.find(p=>p.id===id&&p.alive);
      if(!target)continue;
      const v=owner.interp.get(id)??target;
      ctx.save();ctx.translate(x,y-12);
      const dx=v.x-x,dy=v.y-y+12-v.z,dist=Math.hypot(dx,dy);
      if(dist>0){ctx.rotate(Math.atan2(dy,dx));
        ctx.strokeStyle='rgba(56,21,83,.82)';ctx.lineWidth=7;ctx.beginPath();ctx.moveTo(0,0);ctx.lineTo(dist,0);ctx.stroke();
        ctx.strokeStyle='#e3a8ff';ctx.lineWidth=2;
        for(let d=10+(clock*22)%12;d<dist;d+=12){
          ctx.beginPath();ctx.ellipse(d,0,6,3,(Math.floor(d/12)%2?-.25:.25),0,Math.PI*2);ctx.stroke();
        }
        ctx.fillStyle='#f4c4ff';const pulse=dist*((clock*1.8)%1);ctx.fillRect(pulse-3,-2,6,4);
      }
      ctx.restore();
      ring(ctx,v.x,v.y,Math.max(6,target.radius+5),'#c981eb',2);
    }
  }
  if(t>0){ctx.strokeStyle='#e3b0ff';ctx.lineWidth=2;ctx.beginPath();ctx.arc(x,y,r,-Math.PI/2,-Math.PI/2+2*Math.PI*t);ctx.stroke();}
  ctx.restore();return true;
}

/** A shared control shield status can be applied to any champion. */
export function drawControlShield(ctx:CanvasRenderingContext2D,p:SnapshotPlayer,ip:InterpPos,clock:number):boolean{
  if(!p.statuses?.some(s=>s.kind==='controlShield'))return false;
  ctx.save();ctx.translate(ip.x,ip.y-28-ip.z);
  ctx.fillStyle='rgba(30,13,43,.23)';ctx.strokeStyle='#aa65d9';ctx.lineWidth=3;
  ctx.beginPath();ctx.ellipse(0,0,37,43,0,0,Math.PI*2);ctx.fill();ctx.stroke();
  ctx.strokeStyle='#352041';ctx.lineWidth=5;
  ctx.beginPath();ctx.ellipse(0,0,33,39,0,0,Math.PI*2);ctx.stroke();
  ctx.strokeStyle='#e4adff';ctx.lineWidth=2;
  for(let i=0;i<4;i++){const a=clock*.8+i*Math.PI/2;ctx.beginPath();ctx.ellipse(0,0,34,40,0,a,a+.38);ctx.stroke();}
  ctx.restore();return true;
}
