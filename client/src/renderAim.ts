import type {SnapshotPlayer,SnapshotStructure} from './protocol';
import type {GameRenderer} from './renderer';
import {drawSkillIndicators} from './skillIndicators';
import {drawJannaChargeAim} from './jannaEffects';
import {drawWorldIndicators} from './worldIndicators';

/** Every indicator has an explicit trigger even outside enemy-tower range. */
export function shouldDrawAim(me:SnapshotPlayer,owner:Pick<GameRenderer,'aimedSkill'|'hoveredSkill'|'attackMoveMode'|'hoveredEnemyId'|'mouseInCanvas'>,structures:SnapshotStructure[]):boolean{
  return me.alive&&!!(owner.aimedSkill||owner.hoveredSkill||owner.attackMoveMode||
    owner.mouseInCanvas&&owner.hoveredEnemyId||me.viQCharge?.active||
    me.championId==='pantheon'&&me.skills.Q.active||me.championId==='leesin'&&me.skills.Q.markedCast||
    structures.some(t=>t.alive&&t.kind==='turret'&&t.team!==me.team&&Math.hypot(t.x-me.x,t.y-me.y)<=t.range+me.radius+260));
}

/** Adapt the renderer's current frame to independent indicator modules. */
export function drawAim(owner:GameRenderer,ctx:CanvasRenderingContext2D,authority:SnapshotPlayer):void{
  if(!owner.map||!owner.snapshot)return;
  const cursor=owner.screenToWorld(owner.mouseScreenX,owner.mouseScreenY);
  const me={...authority,...(owner.interp.get(authority.id)??{})};
  drawWorldIndicators(ctx,me,owner.snapshot.structures,cursor,owner.attackMoveMode,owner.mouseInCanvas);
  const action=owner.aimedSkill??owner.hoveredSkill;
  if((!action||action==='Q')&&drawJannaChargeAim(ctx,authority,owner.snapshot.zones??[],owner.map))return;
  const ally=(authority.championId==='leesin'||authority.championId==='braum')&&action==='W'?owner.findAllyUnitAt(cursor.x,cursor.y):
    (authority.championId==='annie'||authority.championId==='morgana'||authority.championId==='janna')&&action==='E'?owner.findAllyAt(cursor.x,cursor.y):undefined;
  const target=owner.findEnemyAt(cursor.x,cursor.y);
  drawSkillIndicators({map:owner.map,snapshot:owner.snapshot,interp:owner.interp,cursor,
    target,ally,mouseInCanvas:owner.mouseInCanvas,
    aimedSkill:owner.aimedSkill,hoveredSkill:owner.hoveredSkill},ctx,authority);
}

export function updateCursor(owner: GameRenderer): void {
    if (!owner.mouseInCanvas) return;
    const w=owner.screenToWorld(owner.mouseScreenX,owner.mouseScreenY);
    const r=owner.minimapRect;
    const minimap=r.w>0&&r.h>0&&owner.mouseScreenX>=r.x&&owner.mouseScreenX<=r.x+r.w&&owner.mouseScreenY>=r.y&&owner.mouseScreenY<=r.y+r.h;
    const me=owner.getLocalPlayer();
    const charging=me?.viQCharge?.active||(me?.championId==='pantheon'&&me.alive&&me.skills.Q.active);
    const mode=minimap?'map':(owner.aimedSkill||charging)?'aim':owner.findEnemyAt(w.x,w.y)||owner.attackMoveMode?'attack':'move';
    if(owner.canvas.dataset.cursor!==mode)owner.canvas.dataset.cursor=mode;
  }
