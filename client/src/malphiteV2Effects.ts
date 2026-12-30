import {softDisc} from './skillVisualField';
import type {ActiveVfx} from './renderer';
import type {SnapshotPlayer,SnapshotProjectile} from './protocol';
import {groundLanding,direction} from './aim';
import type {SkillIndicatorFrame} from './skillIndicators';
import type {SkillGeometry} from './protocol';
import type {AimPoint} from './aim';
const TAU=Math.PI*2,ember='#ffd782',rock='#a58c70',lava='#f7974d';
const clamp=(n:number)=>Math.max(0,Math.min(1,n));
const waveKinds=new Set(['malphite_w_cone','malphite_e','malphite_r_impact','malphite_shield_break']);
function ring(ctx:CanvasRenderingContext2D,r:number,start=0,end=TAU){
  if(r<=0)return;ctx.beginPath();ctx.arc(0,0,r,start,end);ctx.stroke();
}
function stone(ctx:CanvasRenderingContext2D,x:number,y:number,s:number,angle:number){
  ctx.save();ctx.translate(x,y);ctx.rotate(angle);
  ctx.fillStyle='#382e2b';ctx.beginPath();ctx.moveTo(-s,-s*.45);ctx.lineTo(-s*.44,-s);ctx.lineTo(s*.54,-s*.85);ctx.lineTo(s,-s*.1);ctx.lineTo(s*.64,s*.8);ctx.lineTo(-s*.7,s*.65);ctx.closePath();ctx.fill();
  ctx.fillStyle=rock;ctx.beginPath();ctx.moveTo(-s*.75,-s*.4);ctx.lineTo(-s*.35,-s*.8);ctx.lineTo(s*.5,-s*.65);ctx.lineTo(s*.2,s*.1);ctx.lineTo(-s*.65,s*.32);ctx.closePath();ctx.fill();
  ctx.strokeStyle=ember;ctx.lineWidth=Math.max(.7,s*.12);ctx.beginPath();ctx.moveTo(-s*.42,-s*.65);ctx.lineTo(-s*.08,-s*.1);ctx.lineTo(s*.55,-s*.3);ctx.stroke();
  ctx.restore();
}
export function drawMalphiteV2Burst(ctx:CanvasRenderingContext2D,v:ActiveVfx,progress:number):boolean{
  if(!waveKinds.has(v.kind)||v.radius<=0)return false;
  const t=clamp(progress),r=v.radius,half=v.kind==='malphite_w_cone'?(v.halfAngle??0):Math.PI;
  if(half<=0)return false;
  const a=v.kind==='malphite_w_cone'?(v.angle??0):0,fade=1-t;
  ctx.save();ctx.translate(v.x,v.y);ctx.rotate(a);
  ctx.beginPath();ctx.moveTo(0,0);ctx.arc(0,0,r,-half,half);ctx.closePath();ctx.clip();softDisc(ctx,0,0,r,rock,fade*.25);
  if(v.kind!=='malphite_r_impact'){
    ctx.strokeStyle=lava;ctx.lineWidth=5;ctx.globalAlpha=fade*.65;ring(ctx,r*(.15+.82*t),-half,half);
    ctx.strokeStyle=ember;ctx.lineWidth=1.7;ring(ctx,r*(.07+.66*t),-half,half);
  }
  const n=v.kind==='malphite_r_impact'?16:v.kind==='malphite_w_cone'?7:12;
  for(let i=0;i<n;i++){
    const angle=-half+(i+.5)/n*half*2,reach=r*(.3+.66*t),jitter=(i%3-1)*r*.035;
    ctx.strokeStyle=i%3?lava:ember;ctx.lineWidth=i%3?1.8:3;ctx.globalAlpha=fade*.86;
    ctx.beginPath();ctx.moveTo(Math.cos(angle)*reach*.15,Math.sin(angle)*reach*.15);
    ctx.lineTo(Math.cos(angle+.12)*reach*.43,Math.sin(angle+.12)*reach*.43);
    ctx.lineTo(Math.cos(angle-.07)*reach*.72,Math.sin(angle-.07)*reach*.72);
    ctx.lineTo(Math.cos(angle)*reach,Math.sin(angle)*reach);ctx.stroke();
    if(i%2===0)stone(ctx,Math.cos(angle)*(reach+jitter),Math.sin(angle)*(reach+jitter),Math.max(2,5+3*(1-t)),angle+t);
  }
  ctx.restore();return true;
}
export function drawMalphiteQProjectile(ctx:CanvasRenderingContext2D,p:SnapshotProjectile,clock:number){
  ctx.save();ctx.translate(p.x,p.y);ctx.rotate(Math.atan2(p.vy,p.vx));
  const r=p.radius;
  for(let i=1;i<=4;i++){
    ctx.globalAlpha=.55*(1-i/5);stone(ctx,-r*i*.86,Math.sin(i)*r*.4,Math.max(1,r*.24),clock+i);
  }
  ctx.globalAlpha=1;ctx.rotate(clock*7);stone(ctx,0,0,r*.92,0);ctx.restore();
}
export function drawMalphiteV2Aura(ctx:CanvasRenderingContext2D,p:SnapshotPlayer,ip:{x:number;y:number;z:number},clock:number){
  if(p.championId!=='malphite'||!p.alive)return;
  ctx.save();ctx.translate(ip.x,ip.y-ip.z);
  if(p.malphiteShieldActive){
    ctx.strokeStyle='rgba(234,219,188,.8)';ctx.lineWidth=2;
    ctx.beginPath();ctx.ellipse(0,-36,38,45,0,0,TAU);ctx.stroke();
    for(let i=0;i<7;i++){const a=i*TAU/7+clock*.36;ctx.globalAlpha=.65;stone(ctx,Math.cos(a)*37,-35+Math.sin(a)*44,3.8,a);}
  }
  if(p.malphiteWActive){
    ctx.globalAlpha=.7+.18*Math.sin(clock*8);ctx.strokeStyle=ember;ctx.lineWidth=2;ctx.setLineDash([7,6]);
    ctx.beginPath();ctx.ellipse(0,1,31,13,0,0,TAU);ctx.stroke();ctx.setLineDash([]);
    for(let i=0;i<5;i++){const a=i*TAU/5+clock;stone(ctx,Math.cos(a)*32,Math.sin(a)*13,2.8,a);}
  }
  ctx.restore();
}
export function drawMalphiteV2Aim(ctx:CanvasRenderingContext2D,owner:SkillIndicatorFrame,me:SnapshotPlayer,skill:string,g:SkillGeometry,enemy?:AimPoint&{radius:number;id:string}):boolean{
  if(me.championId!=='malphite'||!['Q','W','E','R'].includes(skill))return false;
  const aim=direction(me,owner.mouseInCanvas?owner.cursor:{x:me.x+Math.cos(me.facing)*100,y:me.y+Math.sin(me.facing)*100},me.facing);
  const a=Math.atan2(aim.dy,aim.dx);
  ctx.save();ctx.translate(me.x,me.y);ctx.strokeStyle=ember;ctx.lineWidth=1.8;
  const radius=skill==='W'?me.stats.range+(me.malphiteWActive?0:g.bonusRange??0):g.range;
  ctx.fillStyle='rgba(210,130,64,.06)';ctx.beginPath();ctx.arc(0,0,radius,0,TAU);ctx.fill();ctx.stroke();
  for(let i=0;i<8;i++){const b=i*TAU/8;ctx.lineWidth=3;ring(ctx,radius,b-.035,b+.035);}
  if(skill==='Q'&&enemy){
    const valid=!owner.snapshot.structures.some(s=>s.id===enemy.id)&&Math.hypot(enemy.x-me.x,enemy.y-me.y)<=g.range+enemy.radius;
    ctx.translate(enemy.x-me.x,enemy.y-me.y);ctx.strokeStyle=valid?'#e0ffb0':'#fa8277';ctx.lineWidth=2.5;
    for(let i=0;i<4;i++){const b=i*TAU/4;ring(ctx,enemy.radius+6,b-.28,b+.28);}
  }else if(skill==='W'){
    ctx.rotate(a);const half=g.halfAngle??0;
    if(half>0){ctx.fillStyle='rgba(241,159,87,.13)';ctx.lineWidth=1.5;ctx.beginPath();ctx.moveTo(0,0);ctx.arc(0,0,g.range,-half,half);ctx.closePath();ctx.fill();ctx.stroke();}
  }else if(skill==='R'){
    const aimPoint=owner.mouseInCanvas?owner.cursor:{x:me.x+aim.dx*g.range,y:me.y+aim.dy*g.range};
    const landing=groundLanding(owner.map,owner.snapshot.structures,me,aimPoint,g),x=landing.x-me.x,y=landing.y-me.y;
    ctx.strokeStyle=ember;ctx.setLineDash([9,7]);ctx.beginPath();ctx.moveTo(0,0);ctx.lineTo(x,y);ctx.stroke();ctx.setLineDash([]);
    ctx.translate(x,y);const r=g.radius??0;ctx.fillStyle='rgba(241,159,87,.14)';ctx.beginPath();ctx.arc(0,0,r,0,TAU);ctx.fill();ctx.stroke();
    for(let i=0;i<8;i++){const b=i*TAU/8;ctx.beginPath();ctx.moveTo(Math.cos(b)*r*.74,Math.sin(b)*r*.74);ctx.lineTo(Math.cos(b)*r,Math.sin(b)*r);ctx.stroke();}
  }
  ctx.restore();return true;
}

/** The authored running pose leads the rush. The wake is behind the torso,
 * not a spell emitter on the foot ring. Collision and landing stay unchanged. */
export function drawMalphiteRBodyWake(ctx:CanvasRenderingContext2D,p:SnapshotPlayer,ip:{x:number;y:number;z:number},clock:number):boolean{
  if(p.dashKind!=='malphite_r')return false;
  const angle=p.dashAngle??p.facing,energy=.55+.45*Math.sin(Math.PI*(p.dashProgress??.5));
  ctx.save();ctx.translate(ip.x,ip.y-39-ip.z);ctx.rotate(angle);
  for(let i=0;i<5;i++){
    const side=(i%2?1:-1)*(7+i*3),dist=23+i*13;
    ctx.globalAlpha=(.75-i*.095)*energy;
    ctx.fillStyle=i%2?ember:lava;ctx.fillRect(-dist-14,side,14+energy*9,2+i%2);
    stone(ctx,-dist-8,side+Math.sin(clock*13+i)*4,3+i*.7,clock*3+i);
  }
  ctx.restore();return true;
}
