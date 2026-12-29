import type {SnapshotMessage,SnapshotMinion,SnapshotPlayer} from './protocol';
import type {InterpPos} from './renderer';
import type {AimPoint} from './aim';
type MarkFrame={interp:ReadonlyMap<string,AimPoint>;snapshot?:Pick<SnapshotMessage,'players'|'minions'|'structures'>|null};

type MarkedUnit=SnapshotPlayer|SnapshotMinion;

export function leeQ2State(me:SnapshotPlayer|null|undefined,target:MarkedUnit|undefined){
  if(!me?.alive||me.championId!=='leesin'||!target||!('alive' in target?target.alive:target.hp>0))return;
  const q=me.skills.Q,mark=q.markedCast;
  if(!q.active||!(q.activeTimer&&q.activeTimer>0)||mark?.targetId!==target.id)return;
  const radius=mark.range+target.radius;
  const inRange=Math.hypot(target.x-me.x,target.y-me.y)<=radius;
  const untargetable='untargetable' in target&&!!target.untargetable;
  return {radius,remaining:q.activeTimer,inRange,untargetable,castable:inRange&&!untargetable};
}

/** All range visuals use the same displayed positions; casts stay server-authoritative. */
export function leeQ2VisualState(owner:MarkFrame,me:SnapshotPlayer|null|undefined,target:MarkedUnit|undefined){
  if(!me||!target)return;
  const mp=owner.interp.get(me.id)??me,tp=owner.interp.get(target.id)??target;
  return leeQ2State({...me,x:mp.x,y:mp.y},{...target,x:tp.x,y:tp.y});
}

/** Render every frame while the authoritative recast target remains visible.
 * The cast uses center distance plus that exact target's collision radius. */
export function drawLeeQ2Range(owner:MarkFrame,ctx:CanvasRenderingContext2D,me:SnapshotPlayer):boolean{
  const id=me.skills.Q.markedCast?.targetId;
  if(!id||!owner.snapshot)return false;
  const target=owner.snapshot.players.find(p=>p.id===id)??owner.snapshot.minions.find(m=>m.id===id);
  if(!target)return false;
  const mp=owner.interp.get(me.id)??me,tp=owner.interp.get(target.id)??target;
  const state=leeQ2VisualState(owner,me,target);
  if(!state)return false;
  const {radius,remaining,inRange,untargetable}=state;
  const color=untargetable?'#ff8d99':inRange?'#a3efd0':'#ffbc8c';
  ctx.save();ctx.strokeStyle=color;ctx.lineWidth=2;ctx.setLineDash([12,8]);
  ctx.beginPath();ctx.arc(mp.x,mp.y,radius,0,Math.PI*2);ctx.stroke();ctx.setLineDash([]);
  // Small edge accents emphasize the reachable distance without filling the arena.
  for(let i=0;i<4;i++){
    const a=i*Math.PI/2;ctx.lineWidth=3;
    ctx.beginPath();ctx.arc(mp.x,mp.y,radius,a-.035,a+.035);ctx.stroke();
  }
  ctx.globalAlpha=.7;ctx.strokeStyle=color;ctx.lineWidth=1.5;ctx.setLineDash([5,9]);
  ctx.beginPath();ctx.moveTo(mp.x,mp.y);ctx.lineTo(tp.x,tp.y);ctx.stroke();ctx.setLineDash([]);ctx.globalAlpha=1;
  const label='Q2 '+remaining.toFixed(1)+'s · '+(untargetable?'不可选中':inRange?'距离内':'距离外');
  ctx.font='bold 12px Microsoft YaHei,sans-serif';ctx.textAlign='center';ctx.textBaseline='middle';
  const w=ctx.measureText(label).width+16;
  ctx.fillStyle='rgba(8,20,27,.88)';ctx.fillRect(mp.x-w/2,mp.y+24,w,20);
  ctx.strokeStyle=color;ctx.lineWidth=1;ctx.strokeRect(mp.x-w/2,mp.y+24,w,20);ctx.fillStyle=color;ctx.fillText(label,mp.x,mp.y+34);
  ctx.restore();return true;
}

export function drawLeeTargetGlow(ctx:CanvasRenderingContext2D,ip:InterpPos,r:number,clock:number,inRange?:boolean,blocked=false){
  const color=blocked?'#ff8d99':inRange===false?'#ffb987':'#b5ffe0';
  ctx.save();ctx.strokeStyle=color;ctx.fillStyle='rgba(127,244,196,.07)';ctx.lineWidth=2.5;
  ctx.beginPath();ctx.ellipse(ip.x,ip.y+3,r+11,Math.max(9,r*.47),0,0,Math.PI*2);ctx.fill();ctx.stroke();
  ctx.strokeStyle=blocked?'#ffb5be':inRange===false?'#ffd7ac':'#d2ffe9';ctx.lineWidth=1.8;ctx.setLineDash([7,5]);ctx.lineDashOffset=-clock*14;
  ctx.beginPath();ctx.ellipse(ip.x,ip.y+3,r+16,Math.max(13,r*.62),0,0,Math.PI*2);ctx.stroke();
  ctx.restore();
}

/** Solid dark badge plus concentric sound-wave rune, positioned above the unit. */
export function drawLeeMarkBadge(ctx:CanvasRenderingContext2D,x:number,y:number,clock:number,inRange?:boolean,blocked=false){
  const color=blocked?'#ffacb6':inRange===false?'#ffd0a3':'#cdfde6';
  ctx.save();ctx.translate(x,y);
  ctx.fillStyle='#13352f';ctx.strokeStyle=color;ctx.lineWidth=1.5;
  ctx.beginPath();ctx.moveTo(0,-12);ctx.lineTo(10,-6);ctx.lineTo(10,6);ctx.lineTo(0,12);ctx.lineTo(-10,6);ctx.lineTo(-10,-6);ctx.closePath();ctx.fill();ctx.stroke();
  ctx.strokeStyle=color;ctx.lineWidth=2;
  for(const r of [3,6]){
    ctx.beginPath();ctx.arc(0,0,r,-Math.PI*.75,Math.PI*.75);ctx.stroke();
  }
  ctx.fillStyle=color;ctx.globalAlpha=.65+.35*Math.sin(clock*8);ctx.fillRect(-2,-2,3,3);
  ctx.restore();
}
