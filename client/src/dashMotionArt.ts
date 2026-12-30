import {paintBattleSprite,type BattleSprite} from './battleSprite';
import type {SnapshotPlayer} from './protocol';
import type {InterpPos} from './renderer';
import type {HeroPose} from './heroArt';
import {fxTheme} from './skillFxTheme';
import {particle} from './skillFxParticle';
import {drawViV2DashTrail} from './viV2Effects';
import {drawMalphiteRBodyWake} from './malphiteV2Effects';

const clamp=(x:number)=>Math.max(0,Math.min(1,x));
function progress(p:SnapshotPlayer){return clamp(p.dashProgress??.5);}
function angle(p:SnapshotPlayer){return p.dashAngle??p.facing;}

/** Only live authority dash state chooses phases; no synthetic movement timers. */
export function dashPose(p:SnapshotPlayer):HeroPose{
  const t=progress(p);
  if(p.dashKind==='knockback')return 'stagger';
  if(p.dashKind==='malphite_r')return 'castR';
  if(p.championId==='braum'&&p.dashKind==='hero_dash')return t<.14?'windup':t>.78?'recover':'castW';
  if(p.championId==='maokai'&&p.dashKind==='hero_dash')return t<.14?'windup':t>.78?'recover':'castW';
  if(p.dashKind==='vayne_q')return t<.27?'roll1':t<.72?'dashQ':'roll2';
  if(t<.14)return 'windup';
  if(t>.78)return 'recover';
  return p.dashKind?.endsWith('_r')||p.castSkill==='R'?'dashR':'dashQ';
}

/** Short themed wake behind the last authoritative position. It stays inside
 * the actor texture and never marks a gameplay hitbox. */
export function drawDashTrail(ctx:CanvasRenderingContext2D,p:SnapshotPlayer,ip:InterpPos,clock:number){
  if(!p.dashKind||drawViV2DashTrail(ctx,p,ip,clock)||drawMalphiteRBodyWake(ctx,p,ip,clock))return;
  const t=progress(p),energy=Math.sin(Math.PI*t),forced=p.dashKind==='knockback';
  const theme=forced?fxTheme(undefined,'#b1bcc7'):fxTheme(p.championId,p.themeColor.hex);
  ctx.save();ctx.translate(ip.x,ip.y-10-ip.z);ctx.rotate(angle(p));
  const length=22+48*energy,opacity=(p.invisible||p.untargetable)? .35:1;
  for(let i=0;i<4;i++){
    const distance=length*(.22+i*.2),side=(i%2?-1:1)*(3+i*2);
    ctx.globalAlpha=opacity*(.15+.32*energy)*(1-i*.16);
    ctx.fillStyle=i%2?theme.edge:theme.core;
    ctx.fillRect(-distance-15,side,13+16*energy,2+i%2);
  }
  for(let i=0;i<3;i++){
    const a=clock*9+i*2.4,x=-length*(.38+i*.19),y=Math.sin(a)*10;
    ctx.globalAlpha=opacity*(.15+.42*energy)*(1-i*.13);
    particle(ctx,theme,x,y,2.3+energy*1.7,0);
  }
  ctx.restore();
}

/** Phase-dependent squash/lean is visual only. The feet anchor to the same
 * interpolated world position and the ground ring never changes size. */
export function drawDashSprite(ctx:CanvasRenderingContext2D,p:SnapshotPlayer,sprite:BattleSprite,x:number,y:number,logicalWidth=sprite.width,logicalHeight=sprite.height){
  if(p.dashKind==='malphite_r'){paintBattleSprite(ctx,sprite,x,y,logicalWidth,logicalHeight);return;}
  const t=progress(p),alpha=ctx.globalAlpha;
  const forced=p.dashKind==='knockback',rolling=p.dashKind==='vayne_q';
  const middle=Math.sin(Math.PI*t);
  const sx=forced?1:1+.13*middle,sy=forced?1:1-(rolling? .23:.17)*middle;
  const width=Math.round(logicalWidth*sx),height=Math.round(logicalHeight*sy);
  const px=Math.round(x+(logicalWidth-width)/2),py=Math.round(y+logicalHeight-height);
  if(!forced&&middle>.2){
    const a=angle(p),distance=14+middle*12;
    ctx.globalAlpha=alpha*.20*middle;
    paintBattleSprite(ctx,sprite,Math.round(px-Math.cos(a)*distance),Math.round(py-Math.sin(a)*distance),width,height);
  }
  ctx.globalAlpha=alpha;
  paintBattleSprite(ctx,sprite,px,py,width,height);
}
