import {
  COMBAT_TUNING,
  MALPHITE_R,
  VAYNE_E,
  VAYNE_Q,
  VI_Q,
  VI_R
} from './champions.js';
import {
  applyCC,
  applyDamage,
  applyViWStack,
  getStructureInvulnerable,
  triggerViPassiveShield
} from './combat.js';
import {hasControlShield} from './combatStats.js';
import {interruptOrdinaryDash} from './playerCombatLifecycle.js';
import {isFollowEpochCurrent,withFollowEpoch} from './skillFollow.js';
import {isUntargetable} from './heroKits.js';
import { clampToBridge,rayCircle,sweepTerrain } from './physics.js';
import type { CombatUnit,GameRoomContext,PlayerEntity } from './types.js';

function settleViR(room:GameRoomContext,p:PlayerEntity):void{
  const point=clampToBridge(room,p.x,p.y,p.radius);
  p.x=point.x;p.y=point.y;p.dash=null;p.unstoppable=false;p.anim='idle';
}

function resumeDirectAttack(room:GameRoomContext,p:PlayerEntity,id:string|undefined,onlyInRange=false):void{
  if(!id||!p.alive||p.attackTargetId||p.moveTarget||p.attackMoveTarget||p.pendingCast)return;
  if(p.championId==='lucian'&&(p.heroState.lucianRRemaining??0)>0)return;
  const target=room.getUnit(id);
  if(target?.alive&&target.team!==p.team&&(target.kind!=='player'||room.isEnemyVisibleToTeam(target,p.team))&&
    (target.kind!=='structure'||!getStructureInvulnerable(room,target))&&Math.hypot(target.x-p.x,target.y-p.y)<=p.stats.range+target.radius){
    p.attackTargetId=target.id;p.resumeAttackOnlyInRange=onlyInRange;
  }
}
export function updatePlayerDash(
  room: GameRoomContext,
  p: PlayerEntity,
  dt: number
): void {
  withFollowEpoch(p,p.dash?.followEpoch??null,()=>updateDashInternal(room,p,dt));
}

function updateDashInternal(room:GameRoomContext,p:PlayerEntity,dt:number):void{
  const d = p.dash;
  if (!d) return;
  if(!p.alive){p.dash=null;return;}
  if(!p.unstoppable&&(p.ccHardRemaining>0||p.rootRemaining>0||p.charm||p.knockback)){interruptOrdinaryDash(p);return;}
  d.elapsed += dt;

  if(d.kind==='hero_dash'&&!d.targetId){
    if(p.rootRemaining>0||p.ccHardRemaining>0||p.charm){p.dash=null;p.anim='idle';return;}
    const step=Math.min(d.speed*dt,Math.max(0,d.maxDist-d.traveled));
    const actual=sweepTerrain(room,p.x,p.y,d.dirX,d.dirY,step,p.radius);
    const startX=p.x,startY=p.y;
    p.x+=d.dirX*actual;p.y+=d.dirY*actual;d.traveled+=actual;
    d.onStep?.(startX,startY,p.x,p.y);
    if(!p.alive||p.dash!==d)return;
    if(actual<step-.001||d.traveled>=d.maxDist-.001||d.elapsed>=d.maxDuration){
      p.dash=null;p.anim='idle';d.onPointArrive?.();if(isFollowEpochCurrent(p,d.followEpoch??null))resumeDirectAttack(room,p,d.resumeAttackTargetId,true);
    }
    return;
  }

  if(d.kind==='hero_dash'){
    const target=d.targetId?room.getUnit(d.targetId):null;
    if(!target?.alive||(target.kind==='player'&&isUntargetable(target))||p.rootRemaining>0||p.ccHardRemaining>0||p.charm){p.dash=null;p.anim='idle';return;}
    const contact=p.radius+target.radius;
    const behind=d.behindTargetGap!==undefined,rear=behind?contact+d.behindTargetGap!:0;
    const x=target.x+d.dirX*rear,y=target.y+d.dirY*rear;
    const dx=x-p.x,dy=y-p.y,dist=Math.hypot(dx,dy),gap=Math.max(0,dist-(behind?0:contact));
    const finish=()=>{p.dash=null;p.anim='idle';d.onArrive?.(target);};
    if(gap<=1){finish();return;}
    const step=Math.min(gap,d.speed*dt),actual=sweepTerrain(room,p.x,p.y,dx/dist,dy/dist,step,p.radius);
    p.x+=dx/dist*actual;p.y+=dy/dist*actual;d.traveled+=actual;p.facing=Math.atan2(dy,dx);
    if(actual<step-.001){
      // A blocked rear landing may still hit if the dash actually reached
      // the target. Never cross a wall or root an unreached enemy.
      if(behind&&Math.hypot(target.x-p.x,target.y-p.y)<=contact+1){finish();return;}
      p.dash=null;p.anim='idle';return;
    }
    if(gap-actual<=1){finish();return;}
    if(d.elapsed>=d.maxDuration){p.dash=null;p.anim='idle';}
    return;
  }

  if (d.kind === 'vayne_q') {
    const requested = Math.min(d.speed * dt, Math.max(0, d.maxDist - d.traveled));
    const step = sweepTerrain(room, p.x, p.y, d.dirX, d.dirY, requested, p.radius);
    p.x += d.dirX * step;
    p.y += d.dirY * step;
    d.traveled += step;
    if (step < requested - 0.0001 || d.traveled >= d.maxDist - 0.0001 || d.elapsed >= d.maxDuration) {
      p.dash = null;
      p.anim = 'idle';
      const target = d.resumeAttackTargetId&&isFollowEpochCurrent(p,d.followEpoch??null) ? room.getUnit(d.resumeAttackTargetId) : null;
      if (target?.alive && target.team !== p.team &&
          (target.kind !== 'player' || room.isEnemyVisibleToTeam(target, p.team)) &&
          (target.kind !== 'structure' || !getStructureInvulnerable(room, target)) &&
          Math.hypot(target.x-p.x,target.y-p.y)<=p.stats.range+target.radius) {
        p.attackTargetId = target.id;
      }
      if (p.vayneRRemaining > 0) p.invisibleRemaining = VAYNE_Q.invisDuration;
    }
    return;
  }

  if (d.kind === 'malphite_r') {
    const step = Math.min(d.speed * dt, d.maxDist - d.traveled);
    p.x += d.dirX * step;
    p.y += d.dirY * step;
    d.traveled += step;
    if (d.traveled >= d.maxDist - 0.0001 || d.elapsed >= d.maxDuration) {
      const clamped = clampToBridge(room, p.x, p.y, p.radius);
      p.x = clamped.x;
      p.y = clamped.y;
      p.dash = null;
      p.unstoppable = false;
      p.anim = 'cast';
      p.castSkill = 'R';
      p.animTimer = MALPHITE_R.impactCastSeconds;

      const rIdx = Math.max(0, p.ranks.R - 1);
      const dmg = MALPHITE_R.dmg[rIdx];
      const enemyTeam = p.team === 'blue' ? 'red' : 'blue';
      room.emitEffect({
        kind: 'malphite_r_impact',
        x: p.x,
        y: p.y,
        radius: MALPHITE_R.radius,
        color: p.themeColor.hex,
      });
      for (const u of room.getTeamUnits(enemyTeam)) {
        if (!u.alive || u.kind === 'structure') continue;
        if (Math.hypot(u.x - p.x, u.y - p.y) <= MALPHITE_R.radius + u.radius) {
          applyDamage(room, p, u, dmg, 'magic', 'skill');
          applyCC(room, u, 'knockup', MALPHITE_R.knockupDuration, 0, p.id);
        }
      }
    }
    return;
  }

  if (d.kind === 'vi_q') {
    const requested = Math.min(d.speed * dt, Math.max(0, d.maxDist - d.traveled));
    const ox = p.x, oy = p.y;
    let step = sweepTerrain(room, ox, oy, d.dirX, d.dirY, requested, p.radius);
    const terrainStopped = step < requested - 0.0001;

    const rIdx = Math.max(0, p.ranks.Q - 1);
    const ratio = d.chargeRatio ?? 0;
    const minDmg = VI_Q.minBaseDmg[rIdx] + p.stats.bonusAd * VI_Q.minBonusAdRatio;
    const maxDmg = VI_Q.maxBaseDmg[rIdx] + p.stats.bonusAd * VI_Q.maxBonusAdRatio;
    const dmg = minDmg + (maxDmg - minDmg) * ratio;

    const enemyTeam = p.team === 'blue' ? 'red' : 'blue';
    const hits = room.getTeamUnits(enemyTeam).filter(u => u.alive && u.kind !== 'structure' && !d.hitIds?.has(u.id))
      .map(u => ({ u, distance: Math.hypot(u.x-ox,u.y-oy) <= p.radius+u.radius+VI_Q.corridorRadius ? 0 : rayCircle(ox, oy, d.dirX, d.dirY, u.x, u.y, p.radius + u.radius + VI_Q.corridorRadius) }))
      .filter((h): h is { u: CombatUnit; distance: number } => h.distance !== null && h.distance <= step)
      .sort((a, b) => a.distance - b.distance);
    for (const { u, distance } of hits) {
      d.hitIds?.add(u.id);
      applyDamage(room, p, u, dmg, 'physical', 'skill');
      applyViWStack(room, p, u);
      triggerViPassiveShield(room, p);
      room.emitEffect({ kind: 'vi_q_hit', x: u.x, y: u.y, radius: 42, color: p.themeColor.light },u.kind==='player'?{subjectId:u.id}:undefined);
      if (u.kind === 'player') {
        step = distance;
        const hitX = ox + d.dirX * step, hitY = oy + d.dirY * step;
        applyCC(room, u, 'knockback', VI_Q.stunDuration, 0, p.id);
        startKnockback(room, u, hitX, hitY, VI_Q.knockbackDist, false, 0, p.id);
        p.dash = null;
        p.anim = 'cast';
        p.castSkill = 'Q';
        p.animTimer = VI_Q.impactCastSeconds;
        break;
      }
    }
    p.x = ox + d.dirX * step;
    p.y = oy + d.dirY * step;
    d.traveled += step;
    if (p.dash && (terrainStopped || d.traveled >= d.maxDist - 0.0001 || d.elapsed >= d.maxDuration)) {
      if (terrainStopped) {
        room.emitEffect({kind:'vi_q_blocked',x:p.x,y:p.y,radius:36,color:'#ffbb79'},{subjectId:p.id});
        room.emitEffect({kind:'text',x:p.x,y:p.y-62,text:'碰撞中止',color:'#ffbb79'},{subjectId:p.id});
      }
      p.dash = null;
      p.anim = 'idle';
    }
    return;
  }

  if (d.kind === 'vi_r') {
    const target = d.targetId ? room.getUnit(d.targetId) : null;
    if (!target || !target.alive || target.kind !== 'player' || isUntargetable(target) || d.elapsed >= d.maxDuration) {
      settleViR(room,p);
      return;
    }

    const rIdx = Math.max(0, p.ranks.R - 1);
    const fullDmg = VI_R.dmg[rIdx] + p.stats.bonusAd * VI_R.bonusAdRatio;
    const dx = target.x - p.x;
    const dy = target.y - p.y;
    const dist = Math.hypot(dx, dy);
    const dirX = dist > 0.01 ? dx / dist : 1;
    const dirY = dist > 0.01 ? dy / dist : 0;
    p.facing = Math.atan2(dirY, dirX);

    const contact = p.radius + target.radius;
    const step = Math.min(d.speed * dt, Math.max(0, dist - contact),Math.max(0,d.maxDist-d.traveled));
    d.traveled+=step;
    p.x += dirX * step;
    p.y += dirY * step;

    // Knock aside enemies in path (75% dmg + 0.5s displacement)
    const enemyTeam = p.team === 'blue' ? 'red' : 'blue';
    for (const u of room.getTeamUnits(enemyTeam)) {
      if (!u.alive || u.id === target.id || u.kind === 'structure') continue;
      if (d.hitIds?.has(u.id)) continue;
      if (Math.hypot(u.x - p.x, u.y - p.y) <= VI_R.pathHitRadius + u.radius) {
        d.hitIds?.add(u.id);
        withFollowEpoch(p,null,()=>applyDamage(room, p, u, fullDmg * VI_R.pathKnockAsideDmgRatio, 'physical', 'skill'));
        if (u.kind === 'player' || u.kind === 'minion') {
          applyCC(room, u, 'knockback', VI_R.pathKnockAsideDuration, 0, p.id);
          startKnockback(room, u, p.x, p.y, VI_R.pathKnockAsideDistance, false, 0, p.id, VI_R.pathKnockbackSpeed);
        }
      }
    }

    // Impact target!
    if(!p.alive||p.dash!==d)return;
    if (dist - step <= contact + 0.001) {
      settleViR(room,p);
      p.anim = 'cast';
      p.castSkill = 'R';
      p.animTimer = VI_R.impactCastSeconds;
      applyCC(room, target, 'knockup', VI_R.knockupDuration, 0, p.id);
      applyDamage(room, p, target, fullDmg, 'physical', 'skill');
      triggerViPassiveShield(room, p);
      room.emitEffect({
        kind: 'vi_r_slam',
        x: target.x,
        y: target.y,
        radius: VI_R.pathHitRadius,
        color: p.themeColor.hex,
      },{subjectId:target.id});
    } else if(d.traveled>=d.maxDist-0.001) {
      settleViR(room,p);
    }
  }
}

export function startKnockback(
  _room: GameRoomContext,
  target: CombatUnit,
  fromX: number,
  fromY: number,
  distance: number,
  wallSlamPending: boolean,
  wallSlamBonusDmg: number,
  sourceId: string,
  speedOverride?:number
): void {
  if (!target.alive||target.kind === 'structure') return;
  if (target.kind === 'player' && (target.unstoppable||isUntargetable(target)||hasControlShield(target))) return;
  if(target.kind==='player')interruptOrdinaryDash(target);

  let dx = target.x - fromX;
  let dy = target.y - fromY;
  const len = Math.hypot(dx, dy);
  if (len < 0.01) {
    dx = 1;
    dy = 0;
  } else {
    dx /= len;
    dy /= len;
  }
  const speed = speedOverride ?? (wallSlamPending ? VAYNE_E.knockbackSpeed : VI_Q.knockbackSpeed);
  target.knockback = {
    kind: 'knockback',
    startX: target.x,
    startY: target.y,
    targetX: target.x + dx * distance,
    targetY: target.y + dy * distance,
    dirX: dx,
    dirY: dy,
    maxDist: distance,
    traveled: 0,
    speed,
    elapsed: 0,
    maxDuration: distance / speed + COMBAT_TUNING.knockbackTimeGrace,
    sourceId,
    wallSlamPending,
    wallSlamBonusDmg,
  };
}

export function updateUnitKnockback(
  room: GameRoomContext,
  unit: CombatUnit,
  dt: number
): void {
  if (!unit.alive||unit.kind === 'structure' || !unit.knockback) return;
  const kb = unit.knockback;
  kb.elapsed += dt;

  const totalStep = Math.min(kb.speed * dt, kb.maxDist - kb.traveled);
  const subSteps = 4;
  const subStep = totalStep / subSteps;

  for (let i = 0; i < subSteps; i++) {
    const actual = sweepTerrain(room, unit.x, unit.y, kb.dirX, kb.dirY, subStep, unit.radius);
    unit.x += kb.dirX * actual;
    unit.y += kb.dirY * actual;
    kb.traveled += actual;
    if (actual < subStep - 0.0001) {
      unit.knockback = null;
      if (kb.wallSlamPending) {
        const attacker = kb.sourceId ? room.getUnit(kb.sourceId) : null;
        room.emitEffect({
          kind: 'vayne_wall_slam',
          x: unit.x,
          y: unit.y,
          radius: 56,
          color: '#fde047',
        },unit.kind==='player'?{subjectId:unit.id}:undefined);
        room.emitEffect({
          kind: 'text',
          x: unit.x,
          y: unit.y - 62,
          text: '钉墙眩晕 1.5s!',
          color: '#fbbf24',
        },unit.kind==='player'?{subjectId:unit.id}:undefined);
        applyCC(room, unit, 'stun', VAYNE_E.stunDuration, 0, kb.sourceId);
        applyDamage(room, attacker, unit, kb.wallSlamBonusDmg ?? 0, 'physical', 'skill');
      }
      return;
    }

  }

  if (kb.traveled >= kb.maxDist - 0.5 || kb.elapsed >= kb.maxDuration) {
    unit.knockback = null;
  }
}
