import type {MinionKind,SnapshotPlayer,SnapshotProjectile,Team} from './protocol';
import type {InterpPos} from './renderer';
import {getMinionSprite} from './sprites';

function minion(ctx:CanvasRenderingContext2D,team:Team,kind:MinionKind,size:number,flip=false){
  const sprite=getMinionSprite(team,kind,flip,2);
  ctx.imageSmoothingEnabled=false;
  const w=size,h=size*sprite.height/sprite.width;
  ctx.drawImage(sprite,Math.round(-w/2),Math.round(-h/2),Math.round(w),Math.round(h));
}
function sphere(ctx:CanvasRenderingContext2D,r:number){
  ctx.fillStyle='#241834';ctx.strokeStyle='#cfabff';ctx.lineWidth=2;
  ctx.beginPath();ctx.arc(0,0,r,0,Math.PI*2);ctx.fill();ctx.stroke();
  ctx.fillStyle='#6736a2';ctx.beginPath();ctx.arc(-r*.12,-r*.12,r*.66,0,Math.PI*2);ctx.fill();
  ctx.fillStyle='#e6ccff';ctx.fillRect(-r*.4,-r*.44,r*.32,r*.32);
}
function levitation(ctx:CanvasRenderingContext2D,r:number,clock:number){
  ctx.strokeStyle='#c69dff';ctx.lineWidth=2;
  ctx.beginPath();ctx.ellipse(0,0,r,Math.max(3,r*.48),clock*.5,0,Math.PI*2);ctx.stroke();
  for(let i=0;i<3;i++){
    const a=clock*3+i*Math.PI*2/3;
    ctx.fillStyle='#ebd8ff';ctx.fillRect(Math.cos(a)*r-1,Math.sin(a)*r*.66-1,3,3);
  }
}
/** Held object follows the authoritative hold state, not the cast animation. */
export function drawSyndraCarry(ctx:CanvasRenderingContext2D,p:SnapshotPlayer,ip:InterpPos,clock:number,flip:boolean){
  const w=p.skills.W;
  if(p.championId!=='syndra'||!w.active||!w.heldKind)return;
  const side=flip?-1:1,x=ip.x+side*41,y=ip.y-52-ip.z+Math.sin(clock*5)*4;
  ctx.save();ctx.translate(x,y);
  const r=w.heldKind==='minion'?21:12;
  ctx.fillStyle='rgba(104,63,179,.23)';ctx.beginPath();ctx.arc(0,0,r+3,0,Math.PI*2);ctx.fill();
  if(w.heldKind==='minion')minion(ctx,p.team==='blue'?'red':'blue',w.heldMinionKind??'melee',43,!flip);
  else sphere(ctx,r);
  levitation(ctx,r+3,clock);
  ctx.restore();
}
/** Throw sprites use the same minion art and sphere identity as the held object. */
export function drawSyndraThrow(ctx:CanvasRenderingContext2D,p:SnapshotProjectile):boolean{
  const v=p.visual??'',match=/^syndra_w_minion_(melee|caster|cannon)_throw$/.exec(v);
  if(v!=='syndra_w_sphere_throw'&&!match)return false;
  const r=Math.max(5,p.radius);
  ctx.save();ctx.fillStyle='rgba(181,103,255,.4)';ctx.fillRect(-r*2.6,-r*.3,r*2,r*.6);
  if(match){ctx.rotate(-Math.atan2(p.vy,p.vx));minion(ctx,p.team==='blue'?'red':'blue',match[1] as MinionKind,r*2.45,p.vx<0);}
  else sphere(ctx,r);
  levitation(ctx,r+2,0);
  ctx.restore();return true;
}
