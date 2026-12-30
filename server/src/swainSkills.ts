import config from './config/swain.json' with {type:'json'};
import { applyCC, applyDamage, applyHeal } from './combat.js';
import { computeStats } from './combatStats.js';
import type { HeroKit } from './heroKit.js';
import { addZone, beginCast, detonateZone, direction, enemiesInRadius, findZone, groundPoint, launchLine, lineTargets } from './heroRuntime.js';
import { startKnockback } from './skillDashes.js';
import type { CombatUnit, GameRoomContext, PlayerEntity } from './types.js';

const { P, Q, W, E, R } = config.skills;
const QP = Q.params;
const WP = W.params;
const EP = E.params;
const RP = R.params;
const W_ZONE = 'swain_w';
const R_ZONE = 'swain_r';

function soulCount(p: PlayerEntity): number {
  // Kills/assists are already authoritative, mutually exclusive growth awards.
  // Only skill-generated souls need separate match-persistent storage.
  return (p.heroMatchState.swainSkillSouls ?? 0) + p.kills + p.assists;
}

function healFromSoul(room: GameRoomContext, p: PlayerEntity): void {
  if (p.alive) {
    applyHeal(room, p, p.stats.maxHp * P.params.healMaxHpRatio);
    room.emitEffect({kind:'hero_area',visual:'swain_p', x:p.x,y:p.y,radius:p.radius,color:p.themeColor.light},{subjectId:p.id});
  }
}

function collectSkillSoul(room: GameRoomContext, p: PlayerEntity): void {
  const oldMaxHp = p.stats.maxHp;
  p.heroMatchState.swainSkillSouls = (p.heroMatchState.swainSkillSouls ?? 0) + 1;
  computeStats(p, room);
  // Follow the same max-HP growth semantics as ordinary participation rewards.
  // A soul earned from an already launched spell during death never resurrects.
  if (p.alive) p.hp = Math.min(p.stats.maxHp, p.hp + Math.max(0, p.stats.maxHp - oldMaxHp));
  healFromSoul(room, p);
}

function castDeathHand(room: GameRoomContext, p: PlayerEntity, tx: number, ty: number, rank: number): boolean {
  if (!beginCast(p, 'Q', QP.mana[rank], QP.cd[rank], QP.castSeconds)) return false;
  const { angle } = direction(p, tx, ty);
  p.facing = angle;
  const half = QP.coneHalfAngleDeg * Math.PI / 180;
  const hitCount = new Map<CombatUnit, number>();
  // Resolve actual hull overlap against the five individual piercing rays.
  // Count once per bolt per target; apply one final combined hit per target.
  for (let i = 0; i < QP.boltCount; i++) {
    const a = QP.boltCount === 1 ? angle : angle - half + 2 * half * i / (QP.boltCount - 1);
    const x2 = p.x + Math.cos(a) * QP.range, y2 = p.y + Math.sin(a) * QP.range;
    for (const target of lineTargets(room, p, x2, y2, QP.range, QP.corridorRadius)) {
      hitCount.set(target, (hitCount.get(target) ?? 0) + 1);
    }
    room.emitEffect({kind:'hero_line',visual:(p.heroState.rRemaining??0)>0?'swain_r_q':'swain_q',angle, x:p.x,y:p.y,x2,y2,radius:QP.corridorRadius,color:p.themeColor.light});
  }
  for (const [target, count] of hitCount) {
    applyDamage(room, p, target, QP.dmg[rank] * (1 + (count - 1) * QP.extraBoltDamageRatio), 'magic', 'skill');
  }
  return true;
}

function castVision(room: GameRoomContext, p: PlayerEntity, tx: number, ty: number, rank: number): boolean {
  if (!beginCast(p, 'W', WP.mana[rank], WP.cd[rank], WP.castSeconds)) return false;
  p.facing = direction(p, tx, ty).angle;
  const {x, y} = groundPoint(room, p, tx, ty, WP.range);
  addZone(room, p, {
    x, y, radius:WP.radius, duration:WP.delay, visual:W_ZONE, reveal:true,
    onEnd: () => {
      if (room.getUnit(p.id) !== p || room.matchState === 'ended') return;
      room.emitEffect({kind:'hero_area',visual:'swain_w',x,y,radius:WP.radius,color:p.themeColor.light});
      for (const target of enemiesInRadius(room, p, x, y, WP.radius)) {
        const damage = WP.damage[rank] * (target.kind === 'player' ? 1 : WP.minionDamageRatio);
        const dealt = applyDamage(room,p,target,damage,'magic','skill');
        if (target.alive) {
          applyCC(room,target,'slow',WP.slowDuration,WP.slowPct[rank],p.id);
          // A lethal W contributes the takedown soul instead; never award
          // another skill soul for the same lethal impact.
          if (target.kind === 'player' && dealt > 0) collectSkillSoul(room,p);
        }
      }
      addZone(room,p,{x,y,radius:WP.radius,duration:WP.revealDuration,visual:'swain_w_vision',reveal:true});
    },
  });
  room.emitEffect({kind:'hero_area',visual:'swain_w',x,y,radius:WP.radius,color:p.themeColor.hex,duration:WP.delay,telegraph:true});
  return true;
}

function validPull(room: GameRoomContext, p: PlayerEntity, id: string, expiry: number): PlayerEntity | null {
  const target = room.getUnit(id);
  if (expiry <= room.time || target?.kind !== 'player' || !target.alive || target.team === p.team ||
      target.unstoppable || target.rootRemaining <= 0) return null;
  return Math.hypot(target.x-p.x,target.y-p.y) <= EP.pullRange + target.radius ? target : null;
}

function recastClaw(room: GameRoomContext, p: PlayerEntity): boolean {
  const targets:PlayerEntity[] = [];
  for (const [id,expiry] of p.heroMarks) {
    const target=validPull(room,p,id,expiry);
    if(target)targets.push(target);
  }
  if (!targets.length) return false;
  // Consume the entire recast window before applying displacement or healing;
  // a repeated input cannot harvest the same mark again.
  p.heroMarks.clear();
  p.heroState.ePullRemaining=0;
  for (const target of targets) {
    const dist=Math.hypot(target.x-p.x,target.y-p.y);
    const pull=Math.min(EP.pullDistance, Math.max(0,dist-p.radius-target.radius-EP.pullStopGap));
    if (pull>0) {
      if (!applyCC(room,target,'knockback',pull/EP.pullSpeed,0,p.id)) continue;
      startKnockback(room,target,2*target.x-p.x,2*target.y-p.y,pull,false,0,p.id,EP.pullSpeed);
    }
    collectSkillSoul(room,p);
    room.emitEffect({kind:'hero_line',visual:'swain_e',x:target.x,y:target.y,x2:p.x,y2:p.y,radius:EP.corridorRadius,color:p.themeColor.light});
  }
  return true;
}

function castNevermove(room: GameRoomContext, p: PlayerEntity, tx: number, ty: number, rank: number): boolean {
  if ((p.heroState.ePullRemaining ?? 0)>0) return recastClaw(room,p);
  if ((p.heroState.eFlying ?? 0)>0 || !beginCast(p,'E',EP.mana,EP.cd[rank],EP.castSeconds)) return false;
  p.heroMarks.clear();
  p.heroState.ePullRemaining=0;
  const state=p.heroState;
  p.facing=direction(p,tx,ty).angle;
  state.eFlying=1;
  launchLine(room,p,{
    tx,ty,range:EP.range,radius:EP.corridorRadius,speed:EP.outSpeed,visual:(state.rRemaining??0)>0?'swain_r_e_out':'swain_e_out',
    onHit:target=>applyDamage(room,p,target,EP.outDamage[rank],'magic','skill'),
    onEnd:(x,y,source)=>{
      if(room.getUnit(p.id)!==p || p.heroState!==state){return;}
      const endX=p.x,endY=p.y,range=Math.hypot(endX-x,endY-y);
      if(range<=0){state.eFlying=0;return;}
      launchLine(room,p,{
        tx:endX,ty:endY,startX:x,startY:y,returnFrom:source,range,radius:EP.corridorRadius,
        speed:EP.returnSpeed,visual:'swain_e_return',maxHits:1,
        onHit:primary=>{
          const {x:cx,y:cy}=primary;
          room.emitEffect({kind:'hero_area',visual:'swain_e',x:cx,y:cy,radius:EP.explosionRadius,color:p.themeColor.light});
          for(const target of enemiesInRadius(room,p,cx,cy,EP.explosionRadius)){
            applyDamage(room,p,target,EP.returnDamage[rank],'magic','skill');
            if(!target.alive)continue;
            const rooted=applyCC(room,target,'root',EP.rootDuration,0,p.id);
            if(rooted&&target.kind==='player'&&p.alive&&p.heroState===state){
              p.heroMarks.set(target.id,room.time+Math.min(EP.pullWindow,EP.rootDuration));
            }
          }
          if(p.heroMarks.size)state.ePullRemaining=Math.min(EP.pullWindow,EP.rootDuration);
        },
        onEnd:()=>{state.eFlying=0;},
      });
    },
  });
  return true;
}

function drainPulse(room: GameRoomContext,p:PlayerEntity,rank:number):void{
  let champions=0,minions=0;const life=p.heroState;
  for(const target of enemiesInRadius(room,p,p.x,p.y,RP.radius)){
    if(!p.alive||p.heroState!==life||room.getUnit(p.id)!==p)return;
    const dealt=applyDamage(room,p,target,RP.damagePerSecond[rank]*RP.tickSeconds,'magic','skill');
    if(dealt<=0)continue;
    if(target.kind==='player')champions++;
    else minions++;
  }
  if(!p.alive||p.heroState!==life||room.getUnit(p.id)!==p)return;
  applyHeal(room,p,RP.healPerChampionPerSecond[rank]*RP.tickSeconds*
    (champions+Math.min(minions,RP.maxMinionHealTargets)*RP.minionHealRatio));
}

function castAscension(room:GameRoomContext,p:PlayerEntity,rank:number):boolean{
  const active=findZone(room,p,R_ZONE);
  if(active){
    if(RP.duration-active.remaining<RP.recastDelay-1e-9)return false;
    return detonateZone(room,p,R_ZONE,true);
  }
  if(!beginCast(p,'R',RP.mana,RP.cd[rank],RP.castSeconds))return false;
  const state=p.heroState;
  state.rRemaining=RP.duration;
  let accumulated=0;
  addZone(room,p,{
    x:p.x,y:p.y,radius:RP.radius,duration:RP.duration,visual:R_ZONE,visibility:'owner',
    onTick:dt=>{
      // The area follows the authoritative position; it is not a stationary
      // damage field from the cast location. Death removes it with no burst.
      if(!p.alive||p.heroState!==state||room.getUnit(p.id)!==p){
        detonateZone(room,p,R_ZONE);
        return;
      }
      const zone=findZone(room,p,R_ZONE);
      if(!zone)return;
      zone.x=p.x;zone.y=p.y;state.rRemaining=Math.max(0,zone.remaining);
      accumulated+=Math.max(0,dt);
      while(accumulated+1e-9>=RP.tickSeconds&&p.alive&&p.heroState===state&&room.getUnit(p.id)===p){
        accumulated=Math.max(0,accumulated-RP.tickSeconds);
        drainPulse(room,p,rank);
      }
      if(!p.alive)detonateZone(room,p,R_ZONE);
    },
    onEnd:()=>{
      state.rRemaining=0;
      if(!p.alive||p.heroState!==state||room.getUnit(p.id)!==p||room.matchState==='ended')return;
      room.emitEffect({kind:'hero_area',visual:'swain_r',x:p.x,y:p.y,radius:RP.radius,color:p.themeColor.light});
      for(const target of enemiesInRadius(room,p,p.x,p.y,RP.radius)){
        if(!p.alive||p.heroState!==state||room.getUnit(p.id)!==p)return;
        applyDamage(room,p,target,RP.burstDamage[rank],'magic','skill');
        if(!p.alive||p.heroState!==state||room.getUnit(p.id)!==p)return;
        if(target.alive)applyCC(room,target,'slow',RP.burstSlowDuration,RP.burstSlowPct,p.id);
      }
    },
  });
  return true;
}

export const swainKit: HeroKit = {
  reset(p){
    p.heroState.eFlying=0;
    p.heroState.ePullRemaining=0;
    p.heroState.rRemaining=0;
  },
  modifyStats(p,stats){
    // Fully derived on every recompute, never increment existing stats.
    stats.maxHp+=soulCount(p)*P.params.maxHpPerSoul;
  },
  onAttack(_room,p){if((p.heroState.rRemaining??0)>0)return {visual:'swain_r_aa'};},
  onTakedown(room,p){
    // Kills and assists already contribute to soulCount through their shared
    // authoritative counters. This event supplies only the one-time healing.
    healFromSoul(room,p);
  },
  passive(p){
    const stacks=soulCount(p);
    return {cd:0,maxCd:0,active:stacks>0,stacks};
  },
  tick(room,p,dt){
    p.heroState.ePullRemaining=Math.max(0,(p.heroState.ePullRemaining??0)-dt);
    for(const [id,expiry] of p.heroMarks){
      const target=room.getUnit(id);
      if(expiry<=room.time||target?.kind!=='player'||!target.alive||target.rootRemaining<=0||target.unstoppable){
        p.heroMarks.delete(id);
      }
    }
    if(!p.heroMarks.size)p.heroState.ePullRemaining=0;
  },
  skillState(p,skill){
    if(skill==='E'){
      const time=p.heroState.ePullRemaining??0;
      if(time>0&&p.heroMarks.size>0)return{
        cd:0,manaCost:0,active:true,activeTimer:time,activeDuration:EP.pullWindow,waitingConsume:true,geometry:{kind:'area',range:EP.pullRange}
      };
      if((p.heroState.eFlying??0)>0)return{active:true};
    }
    if(skill==='R'){
      const time=p.heroState.rRemaining??0;
      if(time>0){
        const unlocked=RP.duration-time>=RP.recastDelay-1e-9;
        return {active:true,activeTimer:time,activeDuration:RP.duration,cd:unlocked?0:p.cooldowns.R,
          waitingConsume:unlocked,manaCost:unlocked?0:RP.mana};
      }
    }
    return {};
  },
  cast(room,p,skill,tx,ty,rank){
    switch(skill){
      case 'Q':return castDeathHand(room,p,tx,ty,rank);
      case 'W':return castVision(room,p,tx,ty,rank);
      case 'E':return castNevermove(room,p,tx,ty,rank);
      case 'R':return castAscension(room,p,rank);
      default:return false;
    }
  }
};
