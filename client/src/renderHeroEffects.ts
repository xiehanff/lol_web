import {drawVeigarProjectile,drawVeigarZone} from './veigarEffects';
import {drawProjectileDetail} from './skillBurstArt';
import {drawSummonerProjectile} from './summonerArt';
import type { GameRenderer } from './renderer';
import {drawRosterProjectile,drawRosterAuras,drawRosterZone} from './rosterHeroEffects';
import {drawExpandedProjectile,drawExpandedAuras,drawExpandedZone} from './expandedHeroEffects';
import type { SnapshotProjectile } from './protocol';

function ring(ctx:CanvasRenderingContext2D,x:number,y:number,r:number,color:string,fill:string){
  ctx.save();ctx.strokeStyle=color;ctx.fillStyle=fill;ctx.lineWidth=2;
  ctx.beginPath();ctx.arc(x,y,r,0,Math.PI*2);ctx.fill();ctx.stroke();ctx.restore();
}

/** Long-lived AoE and protection rings must come from live authoritative snapshots. */
export function drawHeroZones(owner:GameRenderer,ctx:CanvasRenderingContext2D):void{
  if(!owner.snapshot)return;
  for(const z of owner.snapshot.zones??[]){
    if(drawVeigarZone(owner,ctx,z)||drawRosterZone(owner,ctx,z)||drawExpandedZone(owner,ctx,z))continue;
    const t=z.duration>0?z.remaining/z.duration:0;
    const color=z.visual==='lux_e'?'#ffdf8d':z.visual==='ashe_vision'?'#91dfff':z.color;
    const fill=z.visual==='lux_e'?'rgba(255,213,100,.12)':z.visual==='ashe_vision'?'rgba(90,195,255,.08)':'rgba(225,215,150,.08)';
    ring(ctx,z.x,z.y,z.radius,color,fill);
    ctx.save();ctx.strokeStyle=color;ctx.lineWidth=4;ctx.beginPath();ctx.arc(z.x,z.y,z.radius+4,-Math.PI/2,-Math.PI/2+Math.PI*2*Math.max(0,Math.min(1,t)));ctx.stroke();
    if(z.visual==='lux_e'||z.visual==='ashe_vision'){
      ctx.fillStyle=color;ctx.globalAlpha=.77;ctx.fillRect(z.x-4,z.y-4,8,8);
      for(let i=0;i<8;i++){const a=owner.animClock*.9+i*Math.PI/4;ctx.fillRect(z.x+Math.cos(a)*z.radius*.76-2,z.y+Math.sin(a)*z.radius*.76-2,4,4);}
    }
    ctx.restore();
  }
  drawExpandedAuras(owner,ctx);drawRosterAuras(owner,ctx);
  for(const p of owner.snapshot.players){
    if(!p.alive||p.championId!=='xinzhao'||!p.skills.R.active)continue;
    const ip=owner.interp.get(p.id)??p,r=p.skills.R.geometry?.range??0;
    if(r>0){ring(ctx,ip.x,ip.y,r,'#e9c775','rgba(239,196,100,.07)');ctx.save();ctx.strokeStyle='#fff2c0';ctx.lineWidth=5;ctx.setLineDash([18,13]);ctx.beginPath();ctx.arc(ip.x,ip.y,r-5,owner.animClock,owner.animClock+Math.PI*2);ctx.stroke();ctx.restore();}
  }
}
export function drawHeroProjectile(owner:GameRenderer,ctx:CanvasRenderingContext2D,p:SnapshotProjectile):void{
  const r=Math.max(3,p.radius),visual=p.visual??'';
  if(visual==='blitz_hook'&&p.ownerId){
    const caster=owner.snapshot?.players.find(u=>u.id===p.ownerId);
    if(caster){
      const from=owner.interp.get(caster.id)??caster;
      ctx.strokeStyle='#50677a';ctx.lineWidth=5;ctx.beginPath();ctx.moveTo(from.x,from.y-7);ctx.lineTo(p.x,p.y);ctx.stroke();
      ctx.strokeStyle='#d7e3e9';ctx.lineWidth=2;ctx.setLineDash([5,6]);ctx.beginPath();ctx.moveTo(from.x,from.y-7);ctx.lineTo(p.x,p.y);ctx.stroke();ctx.setLineDash([]);
    }
  }
  ctx.translate(p.x,p.y);ctx.rotate(Math.atan2(p.vy,p.vx));
  if(drawVeigarProjectile(ctx,p,owner.animClock))return;
  if(visual!=='morgana_q'&&visual!=='braum_r')drawProjectileDetail(ctx,p,owner.animClock);
  if(drawSummonerProjectile(ctx,p)||drawRosterProjectile(ctx,p)||drawExpandedProjectile(ctx,p))return;
  if(visual==='blitz_hook'){
    ctx.fillStyle='#233345';ctx.fillRect(-r,-r,r*2,r*2);
    ctx.fillStyle='#f0c374';ctx.fillRect(-r+3,-r+3,r*2-6,r*2-6);
    ctx.fillStyle='#fff1c9';ctx.fillRect(0,-r+3,r*.65,r*1.45);
    for(let i=-1;i<=1;i++)ctx.fillRect(r*.5,i*r*.55-2,r*.55,4);
  }else if(visual.startsWith('ashe_')){
    const thick=visual==='ashe_r'?r:r*.45,length=visual==='ashe_r'?r*3.5:r*2.6;
    const flurry=visual==='ashe_q';
    ctx.fillStyle='#79cfff';ctx.fillRect(-length,-thick*.3,length*1.65,thick*.6);
    ctx.fillStyle='#e8faff';ctx.beginPath();ctx.moveTo(length*.7,0);ctx.lineTo(0,-thick);ctx.lineTo(0,thick);ctx.closePath();ctx.fill();
    if(flurry){ctx.fillStyle='#a9ecff';ctx.fillRect(-length,-r,length*.85,2);ctx.fillRect(-length,r,length*.85,2);}
    if(visual==='ashe_e'){ctx.fillStyle='#eef7ff';ctx.beginPath();ctx.moveTo(0,0);ctx.lineTo(-r,-r*1.5);ctx.lineTo(r,0);ctx.lineTo(-r,r*1.5);ctx.closePath();ctx.fill();}
  }else if(visual==='lux_e_flight'){
    ctx.fillStyle='rgba(255,213,103,.32)';ctx.beginPath();ctx.arc(0,0,r*1.45,0,Math.PI*2);ctx.fill();
    ctx.fillStyle='#ffdb82';ctx.beginPath();ctx.arc(0,0,r,0,Math.PI*2);ctx.fill();
    ctx.fillStyle='#fff8dc';ctx.beginPath();ctx.arc(-r*.2,-r*.2,r*.45,0,Math.PI*2);ctx.fill();
    ctx.strokeStyle='#fff1a8';ctx.lineWidth=2;ctx.beginPath();ctx.ellipse(0,0,r*1.18,r*.65,Math.PI/4,0,Math.PI*2);ctx.stroke();
  }else if(visual.startsWith('lux_')){
    ctx.fillStyle='rgba(255,225,125,.28)';ctx.beginPath();ctx.arc(0,0,r*1.2,0,Math.PI*2);ctx.fill();
    ctx.fillStyle=visual.includes('_w')?'#bfe9ff':'#ffdd8a';ctx.fillRect(-r*.66,-r*.66,r*1.32,r*1.32);
    ctx.fillStyle='#ffffe3';ctx.fillRect(-r*.35,-r*.35,r*.7,r*.7);
    ctx.fillStyle='rgba(255,225,150,.6)';ctx.fillRect(-r*2,-2,r*1.3,4);
  }else if(visual.startsWith('annie_')){
    ctx.fillStyle='#c7441f';ctx.fillRect(-r*2,-r*.55,r*1.5,r*1.1);
    ctx.fillStyle='#ff8b37';ctx.beginPath();ctx.arc(0,0,r,0,Math.PI*2);ctx.fill();
    ctx.fillStyle='#fff0ac';ctx.fillRect(-r*.35,-r*.4,r*.8,r*.8);
  }else{
    ctx.fillStyle=p.ownerColor;ctx.beginPath();ctx.arc(0,0,r,0,Math.PI*2);ctx.fill();
    ctx.strokeStyle='#ffffff';ctx.lineWidth=1;ctx.stroke();
  }
}
