import {drawEzrealProjectile} from './ezrealEffects';
import {drawJannaProjectile,drawJannaZone} from './jannaEffects';
import {drawTalonBlade,drawTalonParkedBlade} from './talonEffects';
import {softDisc} from './skillVisualField';
import {projectileLaunchFacing} from './projectileMuzzle';
import {muzzleArtLead,PROJECTILE_HEIGHT} from '../../server/src/projectilePlane';
import {drawAnnieV2Projectile} from './annieV2Effects';
import {drawAsheV2Projectile,drawAsheVision} from './asheV2Art';
import {drawBlitzV2Hook} from './blitzV2Effects';
import {drawLucianV2Projectile} from './lucianV2Art';
import {drawLuxV2Projectile,drawLuxV2Zone} from './luxV2Effects';
import {drawMissFortuneV2Projectile,drawMissFortuneRain} from './missFortuneV2Art';
import {drawSyndraV2Projectile,drawSyndraV2Zone} from './syndraV2Effects';
import {drawVeigarV2Q,drawVeigarV2Meteor} from './veigarV2Art';
import {drawXinRRange} from './xinV2Effects';
import {drawVeigarProjectile,drawVeigarZone} from './veigarEffects';
import {drawProjectileDetail} from './skillBurstArt';
import {drawSummonerProjectile} from './summonerArt';
import type { GameRenderer } from './renderer';
import {drawRosterProjectile,drawRosterAuras,drawRosterZone} from './rosterHeroEffects';
import {drawExpandedProjectile,drawExpandedAuras,drawExpandedZone} from './expandedHeroEffects';
import type { SnapshotProjectile,SnapshotZone,SnapshotPlayer } from './protocol';
import {pointInView,type WorldViewport} from './worldViewport';

/** Long-lived AoE and protection rings must come from live authoritative snapshots. */
export function drawHeroZone(owner:GameRenderer,ctx:CanvasRenderingContext2D,z:SnapshotZone):void{
  if(drawJannaZone(ctx,z,owner.animClock))return;
  if(drawTalonParkedBlade(ctx,z,owner.fx.talonBlades.spinClock))return;
  if(drawAsheVision(ctx,z,owner.animClock)||drawLuxV2Zone(ctx,z,owner.animClock)||drawMissFortuneRain(ctx,z,owner.animClock)||drawSyndraV2Zone(ctx,z,owner.animClock)||drawVeigarV2Meteor(ctx,z,owner.animClock)||drawVeigarZone(owner,ctx,z)||drawRosterZone(owner,ctx,z)||drawExpandedZone(owner,ctx,z))return;
    const color=z.visual==='lux_e'?'#ffdf8d':z.visual==='ashe_vision'?'#91dfff':z.color;
    softDisc(ctx,z.x,z.y,z.radius,color,.18);
    ctx.save();
    if(z.visual==='lux_e'||z.visual==='ashe_vision'){
      ctx.fillStyle=color;ctx.globalAlpha=.77;ctx.fillRect(z.x-4,z.y-4,8,8);
      for(let i=0;i<8;i++){const a=owner.animClock*.9+i*Math.PI/4;ctx.fillRect(z.x+Math.cos(a)*z.radius*.76-2,z.y+Math.sin(a)*z.radius*.76-2,4,4);}
    }
    ctx.restore();
}
export function drawHeroAura(owner:GameRenderer,ctx:CanvasRenderingContext2D,p:SnapshotPlayer):void{
  if(!p.alive)return;
  drawExpandedAuras(owner,ctx,undefined,p);drawRosterAuras(owner,ctx,undefined,p);
  if(p.championId==='xinzhao'&&p.skills.R.active){
    const ip=owner.interp.get(p.id)??p,r=p.skills.R.geometry?.range??0;
    drawXinRRange(ctx,ip.x,ip.y,r,owner.animClock);
  }
}
export function drawHeroProjectile(owner:GameRenderer,ctx:CanvasRenderingContext2D,p:SnapshotProjectile,clock=owner.animClock):void{
  if(drawTalonBlade(ctx,p,owner.fx.talonBlades.spinClock))return;
  const r=Math.max(3,p.radius),visual=p.visual??'';
  if(visual==='blitz_hook'&&p.ownerId){
    const caster=owner.snapshot?.players.find(u=>u.id===p.ownerId);
    if(caster){
      const pos=owner.interp.get(caster.id)??caster;
      const angle=projectileLaunchFacing(p),lead=muzzleArtLead('blitz_hook',angle,angle,p.launch?.aimDistance);
      const from={x:pos.x+Math.cos(angle)*lead,y:pos.y-PROJECTILE_HEIGHT+Math.sin(angle)*lead};
      ctx.strokeStyle='#50677a';ctx.lineWidth=5;ctx.beginPath();ctx.moveTo(from.x,from.y);ctx.lineTo(p.x,p.y);ctx.stroke();
      ctx.strokeStyle='#d7e3e9';ctx.lineWidth=2;ctx.setLineDash([5,6]);ctx.beginPath();ctx.moveTo(from.x,from.y);ctx.lineTo(p.x,p.y);ctx.stroke();ctx.setLineDash([]);
    }
  }
  ctx.translate(p.x,p.y);ctx.rotate(Math.atan2(p.vy,p.vx));
  if(drawEzrealProjectile(ctx,p,clock)||drawJannaProjectile(ctx,p,clock))return;
  if(drawAnnieV2Projectile(ctx,p,clock)||drawAsheV2Projectile(ctx,p,clock)||drawLucianV2Projectile(ctx,p,clock)||drawLuxV2Projectile(ctx,p,clock)||drawMissFortuneV2Projectile(ctx,p,clock)||drawSyndraV2Projectile(ctx,p,clock)||drawVeigarV2Q(ctx,p,clock)||drawVeigarProjectile(ctx,p,clock))return;
  if(visual!=='morgana_q'&&visual!=='braum_r'&&visual!=='leona_e')drawProjectileDetail(ctx,p,clock);
  if(drawSummonerProjectile(ctx,p)||drawRosterProjectile(ctx,p)||drawExpandedProjectile(ctx,p))return;
  if(visual==='blitz_hook'){
    drawBlitzV2Hook(ctx,r,clock);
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
