import {pointInView,type WorldViewport} from './worldViewport';
import {softDisc} from './skillVisualField';
import {drawAkaliV2Shuriken,drawAkaliV2Smoke} from './akaliV2Effects';
import {drawJinxRocketV2,drawJinxV2Aura} from './jinxV2Effects';
import {drawLeonaV2Zone,drawLeonaV2Aura} from './leonaV2Effects';
import {drawMaokaiV2Projectile,drawMaokaiV2Zone} from './maokaiV2Effects';
import {drawYiV2Aura} from './yiV2Effects';
import {drawPantheonV2Zone} from './pantheonV2Effects';
import {drawTryndRageAura} from './tryndV2Effects';
import {drawPantheonThrownSpear,drawJinxTrap} from './signatureSkillArt';
import type {GameRenderer} from './renderer';
import type {SnapshotProjectile,SnapshotZone} from './protocol';
import {drawBraumProjectile,drawBraumZone} from './braumEffects';
import {drawMorganaProjectile,drawMorganaZone} from './morganaEffects';
import {drawJinxWProjectile,drawJinxWGuide} from './jinxWArt';
import {drawAkaliRing,drawAkaliAura} from './akaliEffects';
import {drawSyndraThrow} from './syndraCarryArt';
const effectHeroIds=['missfortune','jinx','tryndamere','pantheon','syndra','veigar','akali','masteryi','maokai','leona','morgana','braum'] as const;

const owns=(name:string)=>effectHeroIds.some(id=>name.startsWith(id+'_'));
function circle(ctx:CanvasRenderingContext2D,x:number,y:number,r:number,fill?:string,stroke?:string,width=2){
  if(r<=0)return;
  ctx.beginPath();ctx.arc(x,y,r,0,Math.PI*2);
  if(fill){ctx.fillStyle=fill;ctx.fill();}
  if(stroke){ctx.strokeStyle=stroke;ctx.lineWidth=width;ctx.stroke();}
}
function polygon(ctx:CanvasRenderingContext2D,pts:Array<[number,number]>,fill:string,edge?:string){
  ctx.beginPath();ctx.moveTo(...pts[0]);for(const pt of pts.slice(1))ctx.lineTo(...pt);ctx.closePath();
  ctx.fillStyle=fill;ctx.fill();if(edge){ctx.strokeStyle=edge;ctx.lineWidth=1;ctx.stroke();}
}
function arrow(ctx:CanvasRenderingContext2D,r:number,core:string,edge:string,trail:string){
  ctx.fillStyle=trail;ctx.fillRect(-r*3,-r*.25,r*2.7,r*.5);
  polygon(ctx,[[-r,-r*.65],[r,0],[-r,r*.65]],core,edge);
}
function orb(ctx:CanvasRenderingContext2D,r:number,fill:string,edge:string){
  circle(ctx,0,0,r,fill,edge);circle(ctx,-r*.22,-r*.22,r*.35,edge);
}
function star(ctx:CanvasRenderingContext2D,r:number,color:string){
  polygon(ctx,[[r,0],[r*.25,r*.25],[0,r],[-r*.25,r*.25],[-r,0],[-r*.25,-r*.25],[0,-r],[r*.25,-r*.25]],color);
}
function sapling(ctx:CanvasRenderingContext2D,r:number){
  polygon(ctx,[[-r*.8,-r*.4],[0,-r*.7],[r*.86,-r*.3],[r*.65,r*.7],[-r*.6,r*.7]],'#7c6247','#2c382d');
  ctx.fillStyle='#c6ed95';ctx.fillRect(-r*.45,-r*.22,r*.3,r*.3);ctx.fillRect(r*.15,-r*.22,r*.3,r*.3);
  polygon(ctx,[[0,-r*.4],[-r*.55,-r*.85],[0,-r],[r*.5,-r*.8]],'#a3db77');
}

/** Projectile is already translated and rotated by the caller. Length/trail
 * are presentation; transverse silhouette stays bounded by authority radius. */
export function drawRosterProjectile(ctx:CanvasRenderingContext2D,p:SnapshotProjectile):boolean{
  const v=p.visual??'',r=Math.max(.5,p.radius);
  if(!owns(v))return false;
  if(drawAkaliV2Shuriken(ctx,p)||drawMaokaiV2Projectile(ctx,p)||drawBraumProjectile(ctx,p)||drawSyndraThrow(ctx,p)||drawMorganaProjectile(ctx,p)||drawJinxWProjectile(ctx,p)||drawJinxRocketV2(ctx,p)||drawPantheonThrownSpear(ctx,p))return true;
  ctx.save();
  if(v.startsWith('missfortune_')){
    arrow(ctx,r,v.endsWith('_bounce')?'#ffe7ba':'#ffbb81','#fff4ca','rgba(255,171,96,.42)');
    if(v.endsWith('_bounce'))circle(ctx,0,0,r,undefined,'#ffe1a8',1.2);
  }else if(v.startsWith('jinx_')){
    if(v.includes('rocket')||v==='jinx_r'){
      polygon(ctx,[[-r*3,-r*.55],[-r,-r*.77],[r*.9,-r*.55],[r,0],[r*.9,r*.55],[-r,r*.77],[-r*3,r*.55]],'#78869b','#f6bd89');
      ctx.fillStyle='#ffca8b';ctx.fillRect(-r*3.9,-r*.33,r*.9,r*.66);ctx.fillStyle='#f5e5d5';ctx.fillRect(-r*.6,-r*.35,r*.65,r*.7);
      ctx.fillStyle='#c5596b';ctx.fillRect(r*.25,-r*.45,r*.6,r*.9);
      if(v==='jinx_r'){polygon(ctx,[[-r*2.4,-r*.4],[-r*1.5,-r],[-r*.7,-r*.4]],'#c5596b');polygon(ctx,[[-r*2.4,r*.4],[-r*1.5,r],[-r*.7,r*.4]],'#c5596b');ctx.fillStyle='#ff9669';ctx.fillRect(-r*4.8,-r*.23,r*1.5,r*.46);ctx.fillStyle='#242b39';ctx.fillRect(r*.12,r*.1,r*.65,r*.27);}
    }else arrow(ctx,r,'#eea2ca','#fef0e8','rgba(225,114,171,.45)');
  }else if(v.startsWith('syndra_')){
    circle(ctx,0,0,r,'#33204e','#c394ed');circle(ctx,-r*.2,-r*.18,r*.52,'#7441a2');
    ctx.fillStyle='#e4ccff';ctx.fillRect(-r*.35,-r*.35,r*.25,r*.25);
    if(v==='syndra_r'){ctx.fillStyle='rgba(160,91,239,.5)';ctx.fillRect(-r*2.2,-r*.22,r*1.4,r*.44);}
  }else if(v.startsWith('veigar_')){
    orb(ctx,r,'#7943a5','#dfb9ff');
    ctx.fillStyle='rgba(164,97,229,.5)';ctx.fillRect(-r*2,-r*.2,r,.4*r);
  }else if(v.startsWith('akali_')){
    star(ctx,r,'#cce9d7');circle(ctx,0,0,r*.22,'#42675b');
  }else if(v.startsWith('pantheon_')){
    arrow(ctx,r,'#d6a871','#fff0c0','rgba(202,157,104,.44)');
  }else if(v.startsWith('masteryi_')||v.startsWith('tryndamere_')){
    arrow(ctx,r,'#aee8ca','#f4ffe9','rgba(148,227,191,.38)');
  }else if(v.startsWith('maokai_')){
    if(v==='maokai_r'){
      polygon(ctx,[[-r*1.4,-r*.6],[-r*.4,-r],[r*.7,-r*.7],[r,0],[r*.7,r*.7],[-r*.4,r],[-r*1.4,r*.6]],'#6e8e55','#bee0a3');
      polygon(ctx,[[-r,0],[r,0],[-r*.2,-r*.55],[-r*.2,r*.55]],'#b9d994');
    }else if(v==='maokai_q'){polygon(ctx,[[-r,-r*.85],[r,0],[-r,r*.85],[-r*.25,0]],'#a6bd89','#dcf0ba');polygon(ctx,[[-r*.6,-r*.4],[r*.45,0],[-r*.6,r*.4],[-r*.2,0]],'#75975c');}else sapling(ctx,r);
  }else if(v.startsWith('leona_')){
    arrow(ctx,r,'#f9d272','#fff9d0','rgba(255,194,83,.50)');
  }
  ctx.restore();return true;
}

function zonePalette(v:string):[string,string]{
  if(v.startsWith('missfortune_'))return ['rgba(196,116,78,.12)','#e3bd92'];
  if(v.startsWith('jinx_'))return ['rgba(200,102,151,.11)','#f5afd9'];
  if(v.startsWith('syndra_')||v.startsWith('veigar_'))return ['rgba(113,67,167,.16)','#c49cef'];
  if(v.startsWith('akali_'))return ['rgba(45,64,70,.19)','#95b9b0'];
  if(v.startsWith('maokai_'))return ['rgba(96,147,66,.13)','#b7df8d'];
  if(v.startsWith('leona_'))return ['rgba(238,185,76,.12)','#ffdf93'];
  return ['rgba(203,154,90,.10)','#e6c38e'];
}

/** Precise persistent/telegraphed radius from authoritative zone snapshots. */
export function drawRosterZone(owner:GameRenderer,ctx:CanvasRenderingContext2D,z:SnapshotZone):boolean{
  if(!owns(z.visual))return false;
  if(drawPantheonV2Zone(ctx,z,owner.animClock)||drawLeonaV2Zone(ctx,z,owner.animClock)||drawMaokaiV2Zone(ctx,z,owner.animClock)||drawAkaliRing(ctx,z,owner.animClock,{playerId:owner.localPlayerId,team:owner.localTeam})||drawAkaliV2Smoke(ctx,z,owner.animClock)||drawBraumZone(owner,ctx,z)||drawMorganaZone(owner,ctx,z)||drawJinxTrap(owner,ctx,z))return true;
  const {x,y,radius:r,visual:v}=z,t=z.duration>0?Math.max(0,Math.min(1,z.remaining/z.duration)):0;
  if(r<=0)return true;
  const [fill,edge]=zonePalette(v),clock=owner.animClock;
  ctx.save();
  {
    const warning=v.includes('warning')||v==='leona_r'||v==='leona_r_center'||v==='pantheon_r';
    softDisc(ctx,x,y,r,edge,warning?.28:.18);
    if(v==='missfortune_e'){
      // Rain marks stay inside the true circle rather than implying larger coverage.
      ctx.save();ctx.beginPath();ctx.arc(x,y,r,0,Math.PI*2);ctx.clip();
      ctx.strokeStyle='rgba(255,213,157,.68)';ctx.lineWidth=2;
      for(let i=0;i<10;i++){const a=i*2.399+clock*.8,dist=r*(.1+.82*((i*7)%10)/10),px=x+Math.cos(a)*dist,py=y+Math.sin(a)*dist;ctx.beginPath();ctx.moveTo(px-6,py-8);ctx.lineTo(px+2,py+2);ctx.stroke();}
      ctx.restore();
    }else if(v==='syndra_sphere'){
      ctx.save();ctx.translate(x,y);orb(ctx,r*.85,'#4c2b72','#d0a2f8');ctx.restore();
    }else if(v==='akali_smoke'){
      for(let i=0;i<7;i++){const a=i*Math.PI*2/7+clock*.24;circle(ctx,x+Math.cos(a)*r*.55,y+Math.sin(a)*r*.55,r*.38,'rgba(45,52,63,.30)');}
    }else if(v==='maokai_e_trap'||v==='maokai_e_bush'){
      ctx.save();ctx.translate(x,y);sapling(ctx,Math.min(r*.6,13));ctx.restore();
      if(v.endsWith('bush'))circle(ctx,x,y,r*.65,undefined,'#dcecaf',1.5);
    }else if(v==='leona_r'||v==='pantheon_r'||v.includes('warning')||v==='leona_r_center'){
      circle(ctx,x,y,r*(.20+.62*(1-t)),undefined,edge,2);
      ctx.save();ctx.translate(x,y);
      if(v==='syndra_w_warning'){orb(ctx,Math.min(10,r*.3),'#613586',edge);ctx.strokeStyle=edge;ctx.lineWidth=2;ctx.beginPath();ctx.moveTo(-4,-r*.7);ctx.lineTo(0,-r*.35);ctx.lineTo(4,-r*.7);ctx.stroke();}
      else if(v==='syndra_w_minion_warning'){const m=Math.min(12,r*.33);polygon(ctx,[[-m,-m*.35],[0,-m],[m,-m*.35],[m*.65,m*.75],[-m*.65,m*.75]],'#67518b',edge);ctx.fillStyle='#efe1ff';ctx.fillRect(-m*.46,-m*.12,m*.32,m*.3);ctx.fillRect(m*.14,-m*.12,m*.32,m*.3);ctx.strokeStyle=edge;ctx.lineWidth=2;ctx.beginPath();ctx.moveTo(-5,-r*.72);ctx.lineTo(0,-r*.39);ctx.lineTo(5,-r*.72);ctx.stroke();}
      else if(v==='veigar_w_warning'){const m=Math.min(10,r*.3);polygon(ctx,[[0,-m*1.6],[m*.8,0],[0,m],[-m*.8,0]],'#8055b1',edge);ctx.fillStyle=edge;ctx.fillRect(-2,-r*.7,4,r*.25);}
      else if(v==='pantheon_r'){arrow(ctx,Math.min(8,r*.3),edge,'#fff0c0','rgba(230,195,137,.35)');}
      else if(v==='leona_r_center'){star(ctx,Math.min(18,r*.7),'#fff2b2');}
      else star(ctx,Math.min(13,r*.4),edge);ctx.restore();
    }else if(v==='syndra_r_charge'){
      ctx.save();ctx.translate(x,y);star(ctx,Math.min(r,8),edge);ctx.restore();
    }
  }

  ctx.restore();return true;
}

/** Only snapshot active flags drive these cosmetic buff/guard cues. No range
 * rings are invented for attacks or damage that lacks a zone/geometry. */
export function drawRosterAuras(owner:GameRenderer,ctx:CanvasRenderingContext2D,view?:WorldViewport,only?:import('./protocol').SnapshotPlayer):void{
  for(const p of only?[only]:owner.snapshot?.players??[]){
    if(!p.alive)continue;
    const v=owner.interp.get(p.id)??p,skill=p.skills;
    if(view&&!pointInView(view,v.x,v.y,Math.max(180,...Object.values(skill).flatMap(s=>typeof s==='object'&&s?.active?[s.geometry?.range??0]:[]))+80))continue;
    ctx.save();
    const r=Math.max(1,p.radius);
    drawJinxWGuide(ctx,p,v,owner.animClock);
    drawJinxV2Aura(ctx,p,v,owner.animClock);
    drawAkaliAura(ctx,p,v,owner.animClock);
    if(p.championId==='tryndamere')drawTryndRageAura(ctx,p,v.x,v.y,owner.animClock);else if(p.championId==='pantheon'&&skill.E.active){
      const a=skill.E.aimAngle??p.facing,half=skill.E.geometry?.halfAngle??Math.PI/3;
      ctx.strokeStyle='#f5ce8d';ctx.lineWidth=5;ctx.beginPath();ctx.arc(v.x,v.y,r+9,a-half,a+half);ctx.stroke();
    }else if(p.championId==='masteryi'){
      drawYiV2Aura(ctx,p,{...v,z:0},owner.animClock);
    }
    drawLeonaV2Aura(ctx,p,v,owner.animClock);
    if(p.championId==='missfortune'&&skill.R.active){
      // Two short muzzle trails only; full cone is drawn by authoritative range indicator.
      ctx.translate(v.x,v.y);ctx.rotate(skill.R.aimAngle??p.facing);ctx.strokeStyle='rgba(255,195,136,.8)';ctx.lineWidth=2;
      ctx.beginPath();ctx.moveTo(r,-8);ctx.lineTo(r+23,-8);ctx.moveTo(r,8);ctx.lineTo(r+23,8);ctx.stroke();
    }
    ctx.restore();
  }
}
