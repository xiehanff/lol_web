import lux from './config/lux.json' with { type: 'json' };
import {freeProjectileRay} from './projectilePlane.js';
import { applyCC, applyDamage } from './combat.js';
import type { HeroKit } from './heroKit.js';
import {
  addShield, addZone, beginCast, detonateZone, direction,
  enemiesInRadius, findZone, groundPoint, launchLine, lineTargets, removeZone,
} from './heroRuntime.js';
import type { CombatUnit, GameRoomContext, PlayerEntity } from './types.js';

const { P, Q, W, E, R } = lux.skills;
const LIGHT = '#eac65e';
const ZONE = 'lux_e';
const BEAM = 'lux_r_charge';

function mark(room: GameRoomContext, p: PlayerEntity, target: CombatUnit): void {
  if (p.alive && target.alive && target.kind !== 'structure') {
    p.heroMarks.set(target.id, room.time + P.params.duration);
    room.emitEffect({ kind: 'hero_area',visual:'lux_p', x: target.x, y: target.y, radius: target.radius, color: LIGHT },target.kind==='player'?{subjectId:target.id}:undefined);
  }
}

function detonateMark(room: GameRoomContext, p: PlayerEntity, target: CombatUnit): void {
  const expires = p.heroMarks.get(target.id);
  p.heroMarks.delete(target.id);
  if (target.alive && target.kind !== 'structure' && expires !== undefined && expires > room.time) {
    applyDamage(room, p, target, P.params.baseDmg + P.params.dmgPerLevel * (p.level - 1), 'magic', 'passive');
    room.emitEffect({ kind: 'hero_area',visual:'lux_p', x: target.x, y: target.y, radius: target.radius, color: '#fff4c4' },target.kind==='player'?{subjectId:target.id}:undefined);
  }
}

function castBarrier(room: GameRoomContext, p: PlayerEntity, tx: number, ty: number, rank: number): boolean {
  const w = W.params;
  if (!beginCast(p, 'W', w.mana, w.cd[rank], w.castSeconds)) return false;
  p.facing = direction(p, tx, ty).angle;
  const shield = w.shield[rank];
  const state = p.heroState;
  const isCurrent = () => p.alive && p.heroState === state && room.getUnit(p.id) === p;
  const shieldedOut = new Set<string>();
  const shieldedReturn = new Set<string>();
  const shieldOnce = (target: CombatUnit, seen: Set<string>) => {
    if (!isCurrent() || target.kind !== 'player' || !target.alive || target.team !== p.team || seen.has(target.id)) return;
    seen.add(target.id);
    addShield(target, shield, w.shieldDuration, undefined, p.id);
    room.emitEffect({ kind: 'hero_area',visual:'lux_w', x: target.x, y: target.y, radius: target.radius, color: '#d3e7ff' },{subjectId:target.id});
  };
  shieldOnce(p, shieldedOut);
  launchLine(room, p, {
    tx, ty, range: w.range, radius: w.corridorRadius,
    speed: w.missileSpeed, visual: 'lux_w', targetTeam: 'ally', championsOnly: true,
    cancelWhenOwnerReset: true,
    onHit: target => shieldOnce(target, shieldedOut),
    onEnd: (startX, startY, source) => {
      if (!isCurrent()) return;
      if (Math.hypot(p.x - startX, p.y - startY) <= p.radius + w.corridorRadius) {
        shieldOnce(p, shieldedReturn);
        return;
      }
      launchLine(room, p, {
        tx: p.x, ty: p.y, startX, startY,returnFrom:source,
        range: w.returnMaxTravel,
        radius: w.corridorRadius, speed: w.returnSpeed, visual: 'lux_w_return',
        targetTeam: 'ally', championsOnly: true,
        homeToCaster: true, cancelWhenOwnerReset: true,
        onHit: target => shieldOnce(target, shieldedReturn),
        onEnd: (x, y) => {
          if (Math.hypot(p.x - x, p.y - y) <= p.radius + w.corridorRadius) shieldOnce(p, shieldedReturn);
        },
      });
    },
  });
  return true;
}

function castSingularity(room: GameRoomContext, p: PlayerEntity, tx: number, ty: number, rank: number): boolean {
  if (findZone(room, p, ZONE)) {
    if ((p.heroState.luxE ?? 0) > 0) return detonateZone(room,p,ZONE,true);
    // A reset can happen between runtime ticks; never consume an old zone.
    removeZone(room, p, ZONE);
  }
  const e = E.params;
  if ((p.heroState.luxEFlying ?? 0) > 0 || !beginCast(p, 'E', e.mana[rank], e.cd[rank], e.castSeconds)) return false;
  p.facing = direction(p, tx, ty).angle;
  const state = p.heroState;
  const isCurrent = () => p.alive && p.heroState === state && room.getUnit(p.id) === p;
  const land = (x: number, y: number) => {
    if (!isCurrent()) return;
    state.luxEFlying = 0;
    state.luxE = e.duration;
    addZone(room, p, {
      x, y, radius: e.radius, duration: e.duration, visual: ZONE, reveal: true,
      cancelWhenOwnerReset: true,
      onTick: dt => {
        if (!isCurrent()) return;
        state.luxE = Math.max(0, state.luxE - dt);
        for (const target of enemiesInRadius(room, p, x, y, e.radius)) {
          applyCC(room, target, 'slow', e.slowRefreshSeconds, e.slowPct[rank], p.id);
        }
      },
      onEnd: () => {
        if (!isCurrent()) return;
        state.luxE = 0;
        room.emitEffect({ kind: 'hero_area',visual:'lux_e', x, y, radius: e.radius, color: LIGHT });
        for (const target of enemiesInRadius(room, p, x, y, e.radius)) {
          if (!isCurrent()) return;
          applyDamage(room, p, target, e.damage[rank], 'magic', 'skill');
          if (isCurrent()) mark(room, p, target);
        }
      },
    });
  };
  const { x, y } = groundPoint(room, p, tx, ty, e.range);
  const distance = Math.hypot(x - p.x, y - p.y);
  if (distance <= .001) {
    // Self-cast has no trajectory to travel.
    land(x, y);
  } else {
    state.luxEFlying = 1;
    launchLine(room, p, {
      tx: x, ty: y, range: distance, radius: e.missileRadius, speed: e.missileSpeed,
      targetTeam: 'none', visual: 'lux_e_flight', cancelWhenOwnerReset: true,
      onEnd: land,
    });
  }
  return true;
}

function castFinalSpark(room: GameRoomContext, p: PlayerEntity, tx: number, ty: number, rank: number): boolean {
  const r = R.params;
  if (findZone(room, p, BEAM) || !beginCast(p, 'R', r.mana, r.cd[rank], r.castSeconds)) return false;
  const caster={x:p.x,y:p.y},state=p.heroState;
  const isCurrent=()=>p.alive&&p.heroState===state&&room.getUnit(p.id)===p;
  const {angle}=direction(p,tx,ty);
  const aimDistance=Math.hypot(tx-p.x,ty-p.y),ray=freeProjectileRay(caster,'lux_r',angle,aimDistance,r.range)!;
  p.facing=angle;
  // Transmit the actual collision plane once. Client preview, warning, beam
  // and damage share this fixed muzzle-to-cursor ray throughout windup.
  const {x,y}=ray,x2=x+ray.dx*ray.length,y2=y+ray.dy*ray.length;
  room.emitEffect({kind:'hero_line',visual:'lux_r',x,y,x2,y2,angle,aimDistance,radius:r.corridorRadius,color:'#c2b572',duration:r.castSeconds,telegraph:true});
  addZone(room,p,{
    ...caster,radius:r.telegraphRadius,duration:r.castSeconds,visual:BEAM,visibility:'internal',cancelWhenOwnerReset:true,
    onEnd:()=>{
      if(!isCurrent())return;
      const origin={...p,x,y};
      p.heroState.luxRArtUntil=room.time+.20;p.heroState.luxRArtFacing=angle;
      room.emitEffect({kind:'hero_line',visual:'lux_r',x,y,x2,y2,angle,aimDistance,radius:r.corridorRadius,color:'#fff3ac'});
      for(const target of lineTargets(room,origin,x2,y2,ray.length,r.corridorRadius)){
        if(!isCurrent())return;
        detonateMark(room, p, target);
        if(!isCurrent())return;
        applyDamage(room, p, target, r.damage[rank], 'magic', 'skill');
        if(isCurrent())mark(room, p, target);
      }
    },
  });
  return true;
}

export const luxKit: HeroKit = {
  cast(room, p, skill, tx, ty, rank) {
    // Re-triggering a live E is instantaneous; a new windup must not replace
    // Final Spark's committed cast timer while the beam is still charging.
    if(findZone(room,p,BEAM)&&!(skill==='E'&&(p.heroState.luxE??0)>0&&findZone(room,p,ZONE)))return false;
    switch (skill) {
      case 'Q': {
        const q = Q.params;
        if (!beginCast(p, 'Q', q.mana, q.cd[rank], q.castSeconds)) return false;
        const ownerLife=p.heroState;
        p.facing = direction(p, tx, ty).angle;
        launchLine(room, p, {
          tx, ty, range: q.range, radius: q.corridorRadius, speed: q.missileSpeed,
          visual: 'lux_q', maxHits: q.maxHits,
          onHit: target => {
            applyDamage(room, p, target, q.damage[rank], 'magic', 'skill');
            if (target.alive) applyCC(room, target, 'root', q.rootDuration, 0, p.id);
            if(p.alive&&p.heroState===ownerLife)mark(room,p,target);
          },
        });
        return true;
      }
      case 'W': return castBarrier(room, p, tx, ty, rank);
      case 'E': return castSingularity(room, p, tx, ty, rank);
      case 'R': return castFinalSpark(room, p, tx, ty, rank);
      default: return false;
    }
  },
  reset(p) {
    p.heroMarks.clear();
    p.heroState.luxE = 0;
    p.heroState.luxEFlying = 0;
  },
  tick(room, p) {
    for (const [id, expires] of p.heroMarks) {
      if (expires <= room.time || !room.getUnit(id)?.alive) p.heroMarks.delete(id);
    }
  },
  onAttack(room, p) {
    const ownerLife=p.heroState;
    return {onHit:target=>{if(p.alive&&p.heroState===ownerLife)detonateMark(room,p,target);}};
  },
  passive(p) {
    const stacks = p.heroMarks.size;
    return { cd: 0, maxCd: 0, active: stacks > 0, stacks };
  },
  skillState(p, skill) {
    if (skill !== 'E' || !p.alive) return {};
    if ((p.heroState.luxEFlying ?? 0) > 0) return { active: true };
    const timer = p.heroState.luxE ?? 0;
    if (timer <= 0) return {};
    return { active: true, activeTimer: timer, activeDuration:E.params.duration, waitingConsume: true, cd: 0 };
  },
};
