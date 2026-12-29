import {softDisc,softCorridor} from './skillVisualField';
import {drawSwainV2Burst} from './swainV2Effects';
import {drawAhriV2Burst} from './ahriV2Effects';
import {drawAkaliV2Cast} from './akaliV2Effects';
import {drawAnnieV2Burst} from './annieV2Effects';
import {drawAsheV2Burst} from './asheV2Art';
import {drawBlitzV2Burst} from './blitzV2Effects';
import {drawBraumV2Burst} from './braumV2Effects';
import {drawGarenV2Burst} from './garenV2Effects';
import {drawLeeV2Burst} from './leeV2Effects';
import {drawLeonaV2Burst} from './leonaV2Effects';
import {drawLucianV2Burst} from './lucianV2Art';
import {drawLuxV2Burst} from './luxV2Effects';
import {drawMalphiteV2Burst} from './malphiteV2Effects';
import {drawMaokaiV2Burst} from './maokaiV2Effects';
import {drawYiV2Strike} from './yiV2Effects';
import {drawMissFortuneV2Burst} from './missFortuneV2Art';
import {drawMorganaV2Burst} from './morganaV2Art';
import {drawPantheonV2Burst} from './pantheonV2Effects';
import {drawSyndraV2Burst} from './syndraV2Effects';
import {drawTryndV2Burst} from './tryndV2Effects';
import {drawVeigarV2Burst} from './veigarV2Art';
import {drawXinV2Burst} from './xinV2Effects';
import {drawViV2Burst} from './viV2Effects';
import {drawAkaliBurst} from './akaliEffects';
import {drawSignatureBurst} from './signatureSkillArt';
import type {ActiveVfx} from './renderer';
import type {SnapshotProjectile} from './protocol';
import {fxTheme,knownFxHero,type FxTheme} from './skillFxTheme';
import {particle} from './skillFxParticle';

const tau=2*Math.PI,clamp=(x:number)=>Math.max(0,Math.min(1,x));
const countFor=(r:number)=>Math.min(16,Math.max(6,Math.ceil(r/22)));
const fract=(x:number)=>x-Math.floor(x);

function effectTheme(v:ActiveVfx):FxTheme{
  const theme=fxTheme(v.visual??v.kind,v.color);
  switch(v.visual){
    case 'missfortune_r':return {...theme,motif:'bullet'};
    case 'swain_q':return {...theme,motif:'spark'};
    case 'xinzhao_w':case 'pantheon_q':return {...theme,motif:'spear'};
    case 'pantheon_r':return {...theme,motif:'flame'};
    case 'blitzcrank_r':case 'blitzcrank_e':return {core:'#8fd6fb',edge:'#edfcff',motif:'spark'};
    case 'lux_w':case 'garen_w':return {core:'#a5c9ee',edge:'#e8f6ff',motif:'shield'};
    case 'garen_r':return {core:'#f3c05f',edge:'#fff5c8',motif:'slash'};
    case 'tryndamere_q':return {core:'#8ed5a3',edge:'#ebffcd',motif:'chi'};
    case 'jinx_q':case 'jinx_r':return {core:'#f5945c',edge:'#fff0b3',motif:'rocket'};
    case 'akali_r':return {...theme,motif:'slash'};
  }
  return theme;
}
function conePath(ctx:CanvasRenderingContext2D,r:number,half:number){
  ctx.beginPath();ctx.moveTo(0,0);ctx.arc(0,0,r,-half,half);ctx.closePath();
}
function circlePath(ctx:CanvasRenderingContext2D,r:number){
  ctx.beginPath();ctx.arc(0,0,r,0,tau);
}
function linePath(ctx:CanvasRenderingContext2D,len:number,r:number){
  ctx.beginPath();ctx.moveTo(0,-r);ctx.lineTo(len,-r);ctx.arc(len,0,r,-Math.PI/2,Math.PI/2);
  ctx.lineTo(0,r);ctx.arc(0,0,r,Math.PI/2,Math.PI*1.5);ctx.closePath();
}

function drawCone(ctx:CanvasRenderingContext2D,v:ActiveVfx,t:number,theme:FxTheme){
  const r=v.radius,half=Math.max(0,Math.min(Math.PI,v.halfAngle??0)),fade=Math.min(1,(1-t)*1.55);
  if(r<=0||half<=0)return;
  ctx.translate(v.x,v.y);ctx.rotate(v.angle??0);
  conePath(ctx,r,half);if(v.telegraph){ctx.fillStyle=theme.core;ctx.globalAlpha=.12;ctx.fill();ctx.strokeStyle=theme.edge;ctx.lineWidth=1.5;ctx.globalAlpha=.72;ctx.stroke();}ctx.clip();
  // Multiple radial fronts and bounded thematic particles instead of a flat fill.
  const front=r*(.24+.76*t);
  ctx.strokeStyle=theme.core;ctx.lineWidth=Math.min(10,2+r*.025);ctx.globalAlpha=fade*.65;
  if(v.visual!=='missfortune_r'){ctx.beginPath();ctx.arc(0,0,front,-half,half);ctx.stroke();}
  ctx.strokeStyle=theme.edge;ctx.lineWidth=2;ctx.globalAlpha=fade*.9;
  if(v.visual!=='missfortune_r'){ctx.beginPath();ctx.arc(0,0,front*.91,-half*.91,half*.91);ctx.stroke();}
  if(v.telegraph)return;
  const n=Math.min(18,Math.max(10,countFor(r)+3)),size=Math.max(3,Math.min(9,r*.048));
  for(let i=0;i<n;i++){
    const a=(fract(i*.6180339)*2-1)*half*.90;
    const d=r*Math.min(.97,(.22+.89*t)*(.55+.45*fract(i*.317)));
    ctx.globalAlpha=fade*(.75+.25*fract(i*.71));
    if(v.visual==='missfortune_r'||v.visual==='akali_q'){
      // Short ballistic streaks point down each actual cone ray.
      ctx.strokeStyle=theme.core;ctx.lineWidth=v.visual==='missfortune_r'?2.5:1.5;
      ctx.beginPath();ctx.moveTo(Math.cos(a)*Math.max(0,d-24),Math.sin(a)*Math.max(0,d-24));
      ctx.lineTo(Math.cos(a)*d,Math.sin(a)*d);ctx.stroke();
    }
    particle(ctx,theme,Math.cos(a)*d,Math.sin(a)*d,size*(.65+fract(i*.29)*.55),a+i*.15);
  }
}
function drawArea(ctx:CanvasRenderingContext2D,v:ActiveVfx,t:number,theme:FxTheme){
  const r=v.radius,fade=Math.min(1,(1-t)*1.55);
  if(r<=0)return;
  ctx.translate(v.x,v.y);
  circlePath(ctx,r);if(v.telegraph){ctx.fillStyle=theme.core;ctx.globalAlpha=.13;ctx.fill();ctx.strokeStyle=theme.edge;ctx.lineWidth=2;ctx.globalAlpha=.78;ctx.setLineDash([7,6]);ctx.stroke();ctx.setLineDash([]);}else{softDisc(ctx,0,0,r,theme.core,fade*.21);circlePath(ctx,r);}ctx.clip();
  ctx.strokeStyle=theme.core;ctx.lineWidth=Math.min(7,Math.max(2,r*.04));ctx.globalAlpha=v.telegraph?.68:fade*.72;
  circlePath(ctx,r*(v.telegraph?Math.max(.08,1-t):.17+.79*t));ctx.stroke();
  if(v.telegraph)return;
  const n=countFor(r),size=Math.max(2,Math.min(7,r*.065));
  for(let i=0;i<n;i++){
    const a=i*tau/n+t*.22,d=r*(.15+.76*t)*(.6+.4*fract(i*.37));
    ctx.globalAlpha=fade*(.60+.4*fract(i*.43));particle(ctx,theme,Math.cos(a)*d,Math.sin(a)*d,size,a+t*.4);
  }
}
function drawLine(ctx:CanvasRenderingContext2D,v:ActiveVfx,t:number,theme:FxTheme){
  const dx=(v.x2??v.x)-v.x,dy=(v.y2??v.y)-v.y,len=Math.hypot(dx,dy),r=v.radius,fade=Math.min(1,(1-t)*1.55);
  if(r<=0||len<=0)return;
  ctx.translate(v.x,v.y);ctx.rotate(Math.atan2(dy,dx));
  linePath(ctx,len,r);if(v.telegraph){ctx.globalAlpha=.13;ctx.fillStyle=theme.core;ctx.fill();ctx.strokeStyle=theme.edge;ctx.lineWidth=1.5;ctx.globalAlpha=.7;ctx.setLineDash([9,7]);ctx.stroke();ctx.setLineDash([]);}else{softCorridor(ctx,len,r,theme.core,fade*.3);linePath(ctx,len,r);}ctx.clip();
  if(!v.telegraph&&(v.visual==='lux_r'||v.visual==='lucian_q')){
    const broad=v.visual==='lux_r'?r*1.55:r*.95;
    ctx.strokeStyle=theme.core;ctx.globalAlpha=fade*.6;ctx.lineWidth=broad;
    ctx.beginPath();ctx.moveTo(0,0);ctx.lineTo(len,0);ctx.stroke();
    ctx.strokeStyle=theme.edge;ctx.globalAlpha=fade*.8;ctx.lineWidth=broad*.44;
    ctx.beginPath();ctx.moveTo(0,0);ctx.lineTo(len,0);ctx.stroke();
  }
  ctx.lineWidth=v.telegraph?2:Math.min(8,r*.48+2);ctx.strokeStyle=theme.core;ctx.globalAlpha=v.telegraph?.85:fade*.72;
  ctx.beginPath();ctx.moveTo(0,0);ctx.lineTo(len,0);ctx.stroke();
  if(v.telegraph)return;
  ctx.lineWidth=1.8;ctx.strokeStyle=theme.edge;ctx.globalAlpha=fade*.95;ctx.beginPath();ctx.moveTo(0,0);ctx.lineTo(len,0);ctx.stroke();
  if(v.visual==='lux_r')return; // Native solar particles supplement this authoritative beam.
  const n=Math.min(16,Math.max(5,Math.ceil(len/50))),size=Math.max(2,Math.min(7,r*.25));
  for(let i=0;i<n;i++){
    const x=len*Math.min(.99,(i+.3+t*.7)/n),y=(fract(i*.69)*2-1)*r*.64;
    ctx.globalAlpha=fade*(.54+.46*fract(i*.37));particle(ctx,theme,x,y,size,0);
  }
}

/** All geometry is driven by the original authoritative event, never changed
 * for aesthetics. Legacy untagged generic events retain a neutral fallback. */
export function drawSkillBurst(ctx:CanvasRenderingContext2D,v:ActiveVfx,progress:number):boolean{
  if(drawAhriV2Burst(ctx,v,progress)||drawAkaliV2Cast(ctx,v,progress)||drawAnnieV2Burst(ctx,v,progress)||drawAsheV2Burst(ctx,v,progress)||drawBlitzV2Burst(ctx,v,progress)||drawBraumV2Burst(ctx,v,progress)||drawGarenV2Burst(ctx,v,progress)||drawLeeV2Burst(ctx,v,progress)||drawLeonaV2Burst(ctx,v,progress)||drawLucianV2Burst(ctx,v,progress)||drawLuxV2Burst(ctx,v,progress)||drawMalphiteV2Burst(ctx,v,progress)||drawMaokaiV2Burst(ctx,v,progress)||drawYiV2Strike(ctx,v,progress)||drawMissFortuneV2Burst(ctx,v,progress)||drawMorganaV2Burst(ctx,v,progress)||drawPantheonV2Burst(ctx,v,progress)||drawSyndraV2Burst(ctx,v,progress)||drawTryndV2Burst(ctx,v,progress)||drawVeigarV2Burst(ctx,v,progress)||drawXinV2Burst(ctx,v,progress)||drawSwainV2Burst(ctx,v,progress)||drawViV2Burst(ctx,v,progress)||drawAkaliBurst(ctx,v,progress)||drawSignatureBurst(ctx,v,progress))return true;
  const kind=v.kind,theme=effectTheme(v),t=clamp(progress);
  const isCone=kind==='hero_cone'||kind==='malphite_w_cone'||kind==='vi_e_cone';
  const isLine=kind==='hero_line';
  const isArea=kind==='hero_area'||kind==='malphite_e'||kind==='malphite_r_impact'||kind==='vi_r_slam'||
    (kind!=='vayne_tumble'&&knownFxHero(kind));
  if(!isCone&&!isLine&&!isArea)return false;
  ctx.save();
  if(isCone)drawCone(ctx,v,t,theme);
  else if(isLine)drawLine(ctx,v,t,theme);
  else drawArea(ctx,v,t,theme);
  ctx.restore();return true;
}

/** Two to three cosmetic wake particles per skill projectile. Body and hit
 * radius remain drawn by each existing projectile-specific art function. */
export function drawProjectileDetail(ctx:CanvasRenderingContext2D,p:SnapshotProjectile,clock:number){
  const visual=p.visual;
  if(!visual||!knownFxHero(visual)||p.kind==='hero_aa'&&!/(rocket|_q|_p)/.test(visual))return;
  const r=Math.max(.5,p.radius),theme=fxTheme(visual,p.ownerColor),size=Math.max(1.4,Math.min(4,r*.19));
  ctx.save();
  for(let i=0;i<3;i++){
    const phase=fract(clock*2+i/3),x=-r*(1.1+phase*2.2),y=Math.sin(i*2.4+clock*9)*r*.52;
    ctx.globalAlpha=(1-phase)*.72;particle(ctx,theme,x,y,size*(1-phase*.45),0);
  }
  ctx.restore();
}
