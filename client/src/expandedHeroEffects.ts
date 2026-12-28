import type {GameRenderer} from './renderer';
import type {SnapshotProjectile,SnapshotZone} from './protocol';

function arc(ctx:CanvasRenderingContext2D,x:number,y:number,r:number,start:number,end:number,color:string,width:number){
  ctx.strokeStyle=color;ctx.lineWidth=width;ctx.beginPath();ctx.arc(x,y,r,start,end);ctx.stroke();
}
function circle(ctx:CanvasRenderingContext2D,x:number,y:number,r:number,fill:string,stroke:string){
  ctx.fillStyle=fill;ctx.beginPath();ctx.arc(x,y,r,0,Math.PI*2);ctx.fill();
  if(stroke){ctx.strokeStyle=stroke;ctx.lineWidth=2;ctx.stroke();}
}
export function drawExpandedZone(owner:GameRenderer,ctx:CanvasRenderingContext2D,z:SnapshotZone):boolean{
  if(!z.visual.startsWith('swain_'))return false;
  const t=Math.max(0,Math.min(1,z.remaining/z.duration)),r=z.radius;
  ctx.save();
  if(z.visual==='swain_r'){
    circle(ctx,z.x,z.y,r,'rgba(111,18,52,.13)','#c65f79');
    for(let i=0;i<5;i++){const a=owner.animClock*1.75+i*2*Math.PI/5;arc(ctx,z.x,z.y,r-8,a,a+.62,'#f2a3a6',5);}
    arc(ctx,z.x,z.y,r+3,-Math.PI/2,2*Math.PI*t-Math.PI/2,'#f2a3a6',2);
  }else{
    circle(ctx,z.x,z.y,r,'rgba(160,34,73,.12)','#b76591');
    if(z.visual==='swain_w'){
      const pulse=(1-t)*r;
      arc(ctx,z.x,z.y,r-pulse*.75,0,Math.PI*2,'#f3a2a8',3);
      ctx.fillStyle='#441b35';ctx.beginPath();ctx.ellipse(z.x,z.y,21,10,0,0,Math.PI*2);ctx.fill();
      circle(ctx,z.x,z.y,6,'#f69da9','#ffc2cc');
    }
    arc(ctx,z.x,z.y,r+4,-Math.PI/2,2*Math.PI*t-Math.PI/2,'#d993ac',3);
  }
  ctx.restore();return true;
}
export function drawExpandedAuras(owner:GameRenderer,ctx:CanvasRenderingContext2D):void{
  for(const p of owner.snapshot?.players??[]){
    if(!p.alive)continue;
    const v=owner.interp.get(p.id)??p;ctx.save();
    if(p.championId==='garen'){
      if(p.skills.E.active){
        const radius=p.skills.E.geometry?.range??0;
        if(radius>0){
          circle(ctx,v.x,v.y,radius,'rgba(240,200,104,.075)','#debf7b');
          for(let i=0;i<3;i++){const a=owner.animClock*11+i*Math.PI*2/3;arc(ctx,v.x,v.y,radius-5,a,a+.9,'#ffe5a3',5);}
        }
      }
      if(p.skills.W.active)arc(ctx,v.x,v.y-15,p.radius+13,0,Math.PI*2,'#91cfff',3);
      if(p.skills.Q.active)arc(ctx,v.x,v.y,p.radius+8,0,Math.PI*2,'#f6d779',2);
    }else if(p.championId==='ahri'&&p.skills.W.active){
      const n=p.skills.W.charges??0;for(let i=0;i<n;i++){
        const a=owner.animClock*4+i*2*Math.PI/Math.max(1,n);
        circle(ctx,v.x+Math.cos(a)*37,v.y-17+Math.sin(a)*30,5,'#a0edfa','#bdecff');
      }
    }else if(p.championId==='lucian'&&p.skills.R.active){
      const a=p.skills.R.aimAngle??p.facing;
      ctx.save();ctx.translate(v.x,v.y);ctx.rotate(a);ctx.strokeStyle='rgba(255,223,144,.72)';
      ctx.setLineDash([7,5]);ctx.lineWidth=2;ctx.beginPath();ctx.moveTo(17,-10);ctx.lineTo(61,-10);ctx.moveTo(17,10);ctx.lineTo(61,10);ctx.stroke();ctx.setLineDash([]);ctx.restore();
    }
    if(p.ccType==='charm'){
      ctx.fillStyle='#ffc0db';ctx.beginPath();ctx.arc(v.x-3,v.y-78,4,0,Math.PI*2);ctx.arc(v.x+3,v.y-78,4,0,Math.PI*2);ctx.fill();
      ctx.beginPath();ctx.moveTo(v.x-7,v.y-77);ctx.lineTo(v.x+7,v.y-77);ctx.lineTo(v.x,v.y-68);ctx.closePath();ctx.fill();
    }
    ctx.restore();
  }
}
export function drawExpandedProjectile(ctx:CanvasRenderingContext2D,p:SnapshotProjectile):boolean{
  const r=Math.max(3,p.radius),v=p.visual??'';
  if(v.startsWith('lucian_')){
    if(v==='lucian_r'){
      // Full-width silhouette reflects the server radius on each side.
      const l=r*3.5;
      ctx.fillStyle='rgba(209,164,91,.45)';
      ctx.beginPath();ctx.moveTo(-l,-r*.34);ctx.lineTo(-r,-r);ctx.lineTo(0,-r);ctx.arc(0,0,r,-Math.PI/2,Math.PI/2);ctx.lineTo(-r,r);ctx.lineTo(-l,r*.34);ctx.closePath();ctx.fill();
      ctx.fillStyle='#e1ba77';ctx.fillRect(-l*.8,-r*.68,l*.8,r*1.36);
      ctx.fillStyle='#fff1b4';ctx.beginPath();ctx.ellipse(0,0,r*.83,r*.83,0,0,Math.PI*2);ctx.fill();
      ctx.fillStyle='#fffbe5';ctx.fillRect(-r*1.65,-r*.24,r*2.1,r*.48);
      ctx.strokeStyle='#f5d88e';ctx.lineWidth=2;ctx.beginPath();ctx.moveTo(-r*2.4,-r*.68);ctx.lineTo(-r,-r);ctx.lineTo(0,-r);ctx.moveTo(-r*2.4,r*.68);ctx.lineTo(-r,r);ctx.lineTo(0,r);ctx.stroke();
      return true;
    }
    const l=r*2.5;
    ctx.fillStyle='#c6a96b';ctx.fillRect(-l,-r*.35,l*1.6,r*.7);
    ctx.fillStyle='#fff3bb';ctx.fillRect(0,-r*.65,r*1.1,r*1.3);
    if(v==='lucian_w'){ctx.fillStyle='#ffdf85';ctx.fillRect(-r,-r*.9,r*2,r*1.8);}
  }else if(v.startsWith('ahri_')){
    if(v==='ahri_e'){
      circle(ctx,0,-r*.34,r*.53,'#f58cba','');circle(ctx,0,r*.34,r*.53,'#f58cba','');
      ctx.fillStyle='#ffb8da';ctx.beginPath();ctx.moveTo(-r*.4,-r);ctx.lineTo(-r*.4,r);ctx.lineTo(r,0);ctx.closePath();ctx.fill();
    }else{
      circle(ctx,0,0,r,'rgba(125,218,255,.45)','#9accff');
      circle(ctx,0,0,r*.55,v==='ahri_q_return'?'#e1f1ff':'#64d8ff','#def6ff');
      ctx.fillStyle='rgba(116,218,255,.55)';ctx.fillRect(-r*2,-r*.2,r*1.4,r*.4);
    }
  }else if(v.startsWith('swain_')){
    ctx.fillStyle='#5d233d';ctx.fillRect(-r*1.3,-r*.6,r*2.2,r*1.2);
    for(let i=-1;i<=1;i++){ctx.beginPath();ctx.moveTo(-r,i*r*.5);ctx.lineTo(r,i*r*.5);ctx.lineTo(r*1.7,i*r*.7);ctx.lineTo(r*.6,i*r*.8);ctx.closePath();ctx.fillStyle='#f080a1';ctx.fill();}
  }else if(v.startsWith('leesin_')){
    circle(ctx,0,0,r,'rgba(125,238,194,.25)','#bbf4de');circle(ctx,0,0,r*.48,'#f1ffea','#a5efcb');
    ctx.fillStyle='rgba(125,238,194,.55)';ctx.fillRect(-r*2,-r*.25,r*1.6,r*.5);
  }else return false;
  return true;
}
