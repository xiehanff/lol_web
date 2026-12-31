import {tickAsSlows,tickResistances,tickSlows} from './timedEffects.js';
import {tickSummoners} from './summonerSpells.js';
import {castBlocksWalking} from './castMobility.js';
import {interruptViQCharge} from './viCharge.js';
import {
  CHAMPIONS, XP_REWARDS,
  COMBAT_TUNING, GROWTH_CAPS,
  VAYNE_Q,
  VI_Q, VI_E,
  basicAttackOf,resourceTypeOf
} from './champions.js';
import {
  applyDamage,
  applyViWStack,
  computeStats,
  getStructureInvulnerable,startBasicAttackWindup
} from './combat.js';
import {
  BLUE_FOUNTAIN,
  BUSHES,
  RED_FOUNTAIN
} from './constants.js';
import {
  executeCast,
  getSkillMaxCd,
  targetedCastRange,
  triggerMalphiteWCone,
  triggerViEShockwave,
  updatePlayerDash,
  updateUnitKnockback,
  walkToward
} from './skills.js';
import type {
  CombatUnit,
  PlayerEntity
} from './types.js';

import {applyFollow,loseFollowTarget,recordPrimaryAttack} from './skillFollow.js';
import {refreshTrainingResources} from './training.js';
import {advanceCharm} from './charm.js';
import {basicAttackDamage} from './growthStats.js';
import {heroKitFor,isUntargetable} from './heroKits.js';
import {tickDurableCombatCooldowns,restoreReadyMalphiteShield,interruptOrdinaryDash} from './playerCombatLifecycle.js';
import type { GameRoom } from './gameRoom.js';

/** Resets fire the next authorized AA immediately, not via a second
 * windup. Dashes, control, vision and enemy range are still authoritative. */
function startAttack(ctx:GameRoom,p:PlayerEntity,target:CombatUnit):void{
  if(!startBasicAttackWindup(p,target.id))return;
  p.aaWindupTargetId=null;
  ctx.firePlayerAutoAttack(p,target,p.aaEmpoweredSnapshot);
}
function finishBufferedReset(ctx:GameRoom,p:PlayerEntity):void{
  if(!p.aaResetReady||p.aaCooldown>0||!p.alive||p.ccHardRemaining>0||p.charm||p.knockback||
    p.dash||p.pendingCast||castBlocksWalking(p)||heroKitFor(p.championId)?.canAttack?.(p)===false)return;
  const t=p.attackTargetId?ctx.getUnit(p.attackTargetId):null;
  if(!t?.alive||t.team===p.team||(t.kind==='player'&&(isUntargetable(t)||!ctx.isEnemyVisibleToTeam(t,p.team)))||
    (t.kind==='structure'&&getStructureInvulnerable(ctx,t))||Math.hypot(t.x-p.x,t.y-p.y)>p.stats.range+t.radius)return;
  p.facing=Math.atan2(t.y-p.y,t.x-p.x);startAttack(ctx,p,t);
}

export function updatePlayer(ctx: GameRoom, p: PlayerEntity, dt: number): void {
    tickSummoners(ctx,p,dt);
    tickDurableCombatCooldowns(p,dt);
    // Respawn handling
    if (!p.alive) {
      p.respawnTimer = Math.max(0,p.respawnTimer-dt);
      if (p.respawnTimer <= 0) {
        const spawn = p.team === 'blue' ? BLUE_FOUNTAIN : RED_FOUNTAIN;
        p.alive = true;
        p.x = p.trainingDummy?.x??(spawn.spawnX + (Math.random() - 0.5) * 50);
        p.y = p.trainingDummy?.y??(spawn.spawnY + (Math.random() - 0.5) * 70);
        p.z = 0;
        p.anim = 'idle';
        // Death already cleared every transient state. Respawn only restores
        // resources/placement and shields whose durable timer is now ready.
        computeStats(p,ctx);
        p.hp=p.stats.maxHp;
        p.mp=resourceTypeOf(p.championId)==='rage'?0:p.stats.maxMp;
        restoreReadyMalphiteShield(p);
        if(p.championId==='malphite')computeStats(p,ctx);
      }
      return;
    }

    // Passive ARAM XP & regen
    refreshTrainingResources(p);
    if(!p.trainingDummy)ctx.addPlayerXp(p, XP_REWARDS.passivePerSecond * dt);
    const def = CHAMPIONS[p.championId];
    const lvScale = p.level - 1;
    if(!p.trainingDummy)p.hp = Math.min(p.stats.maxHp, p.hp + ((def.hpRegen + def.hpRegenPerLv * lvScale) / 5) * dt);
    const resource=resourceTypeOf(p.championId);
    if(!p.trainingDummy&&resource!=='rage')p.mp = Math.min(p.stats.maxMp, p.mp + ((def.mpRegen + def.mpRegenPerLv * lvScale) / 5 + COMBAT_TUNING.bonusManaRegenPerSecond) * dt);

    // Fountain fast heal
    const f = p.team === 'blue' ? BLUE_FOUNTAIN : RED_FOUNTAIN;
    if (!p.trainingDummy&&p.x >= f.x1 && p.x <= f.x2 && p.y >= f.y1 && p.y <= f.y2) {
      p.hp = Math.min(p.stats.maxHp, p.hp + COMBAT_TUNING.fountainHpPerSecond * dt);
      if(resource!=='rage')p.mp = Math.min(p.stats.maxMp, p.mp + COMBAT_TUNING.fountainMpPerSecond * dt);
    }

    // Durable skill cooldowns ticked before the death/respawn branch.
    if (p.aaCooldown > 0) p.aaCooldown = Math.max(0, p.aaCooldown - dt);
    if (p.animTimer > 0) p.animTimer = Math.max(0, p.animTimer - dt);

    // Timed shields
    if (p.shields.length > 0) {
      for (const s of p.shields) {
        if (Number.isFinite(s.remaining)) {
          s.remaining -= dt;
        }
      }
      p.shields = p.shields.filter((s) => s.amount > 0 && s.remaining > 0);
    }

    // Status timers
    tickSlows(p,dt);
    tickAsSlows(p,dt);
    if (p.hasteRemaining > 0) {
      p.hasteRemaining = Math.max(0, p.hasteRemaining - dt);
      if (p.hasteRemaining <= 0) p.hastePct = 0;
    }
    if (p.armorShredRemaining > 0) p.armorShredRemaining = Math.max(0, p.armorShredRemaining - dt);
    if (p.invisibleRemaining > 0) p.invisibleRemaining = Math.max(0, p.invisibleRemaining - dt);
    if (p.bushRevealTimer > 0) p.bushRevealTimer = Math.max(0, p.bushRevealTimer - dt);

    // Bush detection
    p.inBush = BUSHES.some(
      (b) => p.x >= b.x && p.x <= b.x + b.w && p.y >= b.y && p.y <= b.y + b.h
    );

    // Decay Vi W stacks on ctx player (4s)
    for (const [k, v] of p.viWStacksBy.entries()) {
      v.timer -= dt;
      if (v.timer <= 0) p.viWStacksBy.delete(k);
    }

    // Champion-specific passive & buff timers
    if (p.championId === 'vayne') {
      if (p.vayneRRemaining > 0) {
        p.vayneRRemaining = Math.max(0, p.vayneRRemaining - dt);
      }
      if (p.vayneQEmpowered) {
        p.vayneQEmpowerTimer -= dt;
        if (p.vayneQEmpowerTimer <= 0) {
          p.vayneQEmpowered = false;
          p.vayneQWaitingCd = false;
          p.cooldowns.Q = getSkillMaxCd(p, 'Q');
        }
      }
    } else if (p.championId === 'malphite') {
      if (p.malphiteWActiveTimer > 0) {
        p.malphiteWActiveTimer = Math.max(0, p.malphiteWActiveTimer - dt);
        if (p.malphiteWActiveTimer <= 0) p.malphiteWFirstHitReady = false;
      }
      restoreReadyMalphiteShield(p);
    } else if (p.championId === 'vi') {
      if (p.viWAsBuffTimer > 0) {
        p.viWAsBuffTimer = Math.max(0, p.viWAsBuffTimer - dt);
        if (p.viWAsBuffTimer <= 0) p.viWAsBuffPct = 0;
      }
      if (p.viECastDelay > 0) p.viECastDelay = Math.max(0, p.viECastDelay - dt);
      if (p.viEEmpowered) {
        p.viEEmpowerTimer -= dt;
        if (p.viEEmpowerTimer <= 0) p.viEEmpowered = false;
      }
      if (p.viQCharging) {
        p.viQChargeElapsed += dt;
        if (p.viQChargeElapsed >= VI_Q.maxChargeTime) {
          // Charge timeout uses the existing interrupted refund/cooldown.
          interruptViQCharge(ctx,p,false);
        }
      }
    }

    if(p.ccHardRemaining>0||p.rootRemaining>0||p.charm||p.knockback)interruptOrdinaryDash(p);
    p.rootRemaining=Math.max(0,p.rootRemaining-dt);
    p.silenceRemaining=Math.max(0,p.silenceRemaining-dt);
    p.blindRemaining=Math.max(0,(p.blindRemaining??0)-dt);
    if(p.attackDamageReduction){p.attackDamageReduction.remaining-=dt;if(p.attackDamageReduction.remaining<=0)p.attackDamageReduction=undefined;}
    tickResistances(p,dt);
    heroKitFor(p.championId)?.tick?.(ctx,p,dt);
    refreshTrainingResources(p);
    // Recompute stats dynamically before movement/combat
    computeStats(p, ctx);

    if(advanceCharm(ctx,p,dt))return;

    // Airborne visual height
    if (p.ccHardType === 'knockup' && p.ccHardRemaining > 0) {
      const progress = 1 - p.ccHardRemaining / Math.max(0.1, p.ccHardTotal);
      p.z = Math.sin(progress * Math.PI) * 34;
    } else {
      p.z = 0;
    }

    // Hard CC countdown
    if (p.ccHardRemaining > 0) {
      p.ccHardRemaining = Math.max(0, p.ccHardRemaining - dt);
      if (p.ccHardRemaining <= 0) p.ccHardType = null;
    }

    // Knockback physics
    if (p.knockback) {
      updateUnitKnockback(ctx, p, dt);
      return;
    }

    // Active dash (Q/R)
    if (p.dash) {
      updatePlayerDash(ctx, p, dt);
      return;
    }

    // Cannot act while hard CC'd
    if (p.ccHardRemaining > 0) {
      p.anim = 'idle';
      return;
    }

    if (heroKitFor(p.championId)?.canMove?.(p)===false){p.aaWindup=0;p.aaWindupTargetId=null;return;}
    if (castBlocksWalking(p)) return;

    if(p.trainingDummy){p.anim='idle';return;}

    // Handle pending point-and-click cast walking into range
    if (p.pendingCast) {
      const tgt = ctx.getUnit(p.pendingCast.targetId);
      if (!tgt || !tgt.alive || (tgt.kind === 'player' && !ctx.isEnemyVisibleToTeam(tgt, p.team))) {
        p.pendingCast = null;
        p.moveTarget = null;
      } else {
        p.moveTarget = { x: tgt.x, y: tgt.y };
        const castRange = targetedCastRange(p, p.pendingCast.skill, tgt.id, ctx.time);
        if (Math.hypot(tgt.x - p.x, tgt.y - p.y) <= castRange + tgt.radius) {
          const pc = p.pendingCast;
          p.pendingCast = null;
          p.moveTarget = null;
          executeCast(ctx, p, pc.skill, tgt.x, tgt.y, tgt.id, true);
          return;
        }
      }
    }

    applyFollow(ctx,p);

    // Attack-move target acquisition
    if (p.attackMoveTarget && !p.attackTargetId) {
      const enemy = ctx.findAutoTargetForPlayer(p, p.stats.range + COMBAT_TUNING.autoTargetExtraRange);
      if (enemy) {
        p.attackTargetId = enemy.id;
      }
    }

    // Loss of vision cancels an unfinished attack immediately, not one windup later.
    if(p.attackTargetId){
      const target=ctx.getUnit(p.attackTargetId);
      if(!target?.alive||target.team===p.team||(target.kind==='player'&&!ctx.isEnemyVisibleToTeam(target,p.team))){
        loseFollowTarget(p,p.attackTargetId);p.attackTargetId=null;p.resumeAttackOnlyInRange=false;
        p.aaWindup=0;p.aaWindupTargetId=null;p.animTimer=0;p.anim='idle';
        p.moveTarget=p.attackMoveTarget?{...p.attackMoveTarget}:null;
      }
    }
    const attackAllowed=heroKitFor(p.championId)?.canAttack?.(p)!==false;
    if(!attackAllowed){p.aaWindup=0;p.aaWindupTargetId=null;}

    // Attack windup completion
    if (p.aaWindup > 0) {
      p.aaWindup -= dt;
      if (p.aaWindup <= 0) {
        const tgt = p.aaWindupTargetId ? ctx.getUnit(p.aaWindupTargetId) : null;
        p.aaWindupTargetId = null;
        // E armed during an ordinary swing must not retroactively extend its range.
        const range=p.stats.range-(p.championId==='vi'&&p.viEEmpowered&&!p.aaEmpoweredSnapshot?VI_E.bonusRange:0);
        if (tgt && tgt.alive && (tgt.kind !== 'player' || ctx.isEnemyVisibleToTeam(tgt, p.team)) && Math.hypot(tgt.x - p.x, tgt.y - p.y) <= range + tgt.radius + (tgt.kind === 'structure' ? 0 : basicAttackOf(p.championId).windupTolerance)) {
          ctx.firePlayerAutoAttack(p, tgt, p.aaEmpoweredSnapshot);
          finishBufferedReset(ctx,p);
          // Keep real contact visible for two snapshots; does not hold movement or AA cooldown.
          if(p.alive)p.animTimer=Math.max(p.animTimer,basicAttackOf(p.championId).animationSeconds*.32+dt*2.1);
        }
      }
      if(p.alive)p.anim = 'attack';
      return;
    }

    // Follow & attack target
    if (p.attackTargetId && !p.viQCharging) {
      const tgt = ctx.getUnit(p.attackTargetId);
      if (
        !tgt ||
        !tgt.alive ||
        tgt.team === p.team ||
        (tgt.kind === 'player' && !ctx.isEnemyVisibleToTeam(tgt, p.team))
      ) {
        loseFollowTarget(p,p.attackTargetId);p.attackTargetId = null;p.resumeAttackOnlyInRange=false;
        if (p.attackMoveTarget) {
          p.moveTarget = { ...p.attackMoveTarget };
        }else p.moveTarget=null;
      } else {
        const dist = Math.hypot(tgt.x - p.x, tgt.y - p.y);
        const effRange = p.stats.range + tgt.radius;
        if (dist <= effRange) {
          p.moveTarget = null;
          p.facing = Math.atan2(tgt.y - p.y, tgt.x - p.x);
          if(!attackAllowed){p.anim='idle';return;}
          if (p.aaCooldown <= 0) {
            // Start quick responsive AA windup
            if(p.aaResetReady&&(tgt.kind==='player'&&isUntargetable(tgt)||tgt.kind==='structure'&&getStructureInvulnerable(ctx,tgt)))return;
            startAttack(ctx,p,tgt);
          } else {
            p.anim = p.animTimer > 0 ? 'attack' : 'idle';
          }
          return;
        } else if(p.resumeAttackOnlyInRange){
          p.attackTargetId=null;p.resumeAttackOnlyInRange=false;p.moveTarget=null;
        } else {
          p.moveTarget = { x: tgt.x, y: tgt.y };
        }
      }
    }

    // Move toward moveTarget
    if (p.moveTarget) {
      if(p.rootRemaining>0){p.anim='idle';return;}
      const dx = p.moveTarget.x - p.x;
      const dy = p.moveTarget.y - p.y;
      const dist = Math.hypot(dx, dy);
      if (dist <= 6) {
        p.moveTarget = null;
        p.attackMoveTarget = null;
        p.anim = p.animTimer > 0 ? p.anim : 'idle';
      } else {
        const step = Math.min(p.stats.ms * dt, dist);
        const structureTarget=p.attackTargetId?ctx.structures.get(p.attackTargetId):undefined;
        const clamped = walkToward(ctx,p.x,p.y,p.moveTarget.x,p.moveTarget.y,p.radius,step,structureTarget?.id);
        const moved = Math.hypot(clamped.x - p.x, clamped.y - p.y);
        if(moved>0.1)p.facing=Math.atan2(clamped.y-p.y,clamped.x-p.x);
        p.x = clamped.x;
        p.y = clamped.y;
        p.anim = moved > 0.1 ? 'walk' : 'idle';
      }
    } else if (p.animTimer <= 0) {
      p.anim = 'idle';
    }
  }

export function firePlayerAutoAttack(ctx: GameRoom, p: PlayerEntity, target: CombatUnit, snapshotFlag: boolean): void {
    if(!p.alive||p.charm||!target.alive||(target.kind==='player'&&isUntargetable(target))||heroKitFor(p.championId)?.canAttack?.(p)===false)return;
    // Blind consumes the actual attack, but the fired attack misses.
    if((p.blindRemaining??0)>0){ctx.emitEffect({kind:'text',x:p.x,y:p.y-42,text:'未命中',color:'#f5dda0'},{subjectId:p.id});return;}
    recordPrimaryAttack(ctx,p,target);
    // Breaking stealth / bush reveal on AA
    p.invisibleRemaining = 0;
    p.bushRevealTimer = COMBAT_TUNING.bushRevealSeconds;

    if (p.championId === 'vayne') {
      const empowered = p.vayneQEmpowered;
      p.aaEmpoweredSnapshot=empowered;
      let dmg = p.stats.ad;
      if (empowered && p.ranks.Q > 0) {
        const bonusRatio = VAYNE_Q.bonusAdRatio[p.ranks.Q - 1];
        dmg += p.stats.ad * bonusRatio;
        p.vayneQEmpowered = false;
        p.vayneQWaitingCd = false;
        // Start Q cooldown NOW after empowered AA fires! (1:1 LOL rule)
        p.cooldowns.Q = getSkillMaxCd(p, 'Q');
      }
      const hit=basicAttackDamage(p,target,dmg);
      ctx.projectiles.push({
        id: `proj_${ctx.nextEntityId++}`,
        kind: 'vayne_aa',
        visual:p.vayneRRemaining>0?'vayne_r_aa':'vayne_aa',
        ownerLife:p.heroState,
        team: p.team,
        ownerId: p.id,
        ownerColor: empowered ? p.themeColor.light : p.themeColor.hex,
        targetId: target.id,
        x: p.x,
        y: p.y,
        vx: 0,
        vy: 0,
        speed: basicAttackOf('vayne').projectile!.speed,
        radius: empowered ? basicAttackOf('vayne').projectile!.empoweredRadius : basicAttackOf('vayne').projectile!.radius,
        damage: hit.damage,
        critical:hit.critical,
        dmgType: 'physical',
        sourceTag: 'aa',
        empowered,
        applyVayneW: true,
      });
      return;
    }

    if (p.championId === 'malphite') {
      const hit=basicAttackDamage(p,target,p.stats.ad);
      applyDamage(ctx,p,target,hit.damage,'physical','aa',hit.critical);
      if (p.alive&&p.malphiteWActiveTimer > 0 && p.ranks.W > 0) {
        const firstHit = p.malphiteWFirstHitReady;
        p.malphiteWFirstHitReady = false;
        triggerMalphiteWCone(ctx, p, target, firstHit);
      }
      return;
    }

    if(p.championId==='vi'){
      // Preserve the actual consumed empowerment for the strike's visual phase.
      const empowered=snapshotFlag&&p.viEEmpowered&&p.ranks.E>0;
      p.aaEmpoweredSnapshot=empowered;
      const hit=basicAttackDamage(p,target,p.stats.ad);
      applyDamage(ctx,p,target,hit.damage,'physical','aa',hit.critical);
      if(!p.alive)return;
      if (empowered) {
        p.viEEmpowered = false;
        triggerViEShockwave(ctx, p, target);
      } else {
        applyViWStack(ctx, p, target);
      }
      return;
    }

    const attack=heroKitFor(p.championId)?.onAttack?.(ctx,p,target);
    const hit=basicAttackDamage(p,target,attack?.damage??p.stats.ad);
    const critScale=hit.critical?GROWTH_CAPS.critDamageMultiplier:1;
    const projectile=basicAttackOf(p.championId).projectile;
    const ownerLife=p.heroState;
    const currentLife=()=>p.alive&&p.heroState===ownerLife&&ctx.players.get(p.id)===p;
    const flurry=p.championId==='ashe'&&(p.heroState.asheFlurryTimer??0)>0;
    if(projectile){
      ctx.projectiles.push({id:'proj_'+ctx.nextEntityId++,kind:'hero_aa',ownerLife,visual:attack?.visual??(flurry?'ashe_q':p.championId+'_aa'),team:p.team,
        ownerId:p.id,ownerColor:p.themeColor.light,targetId:target.id,x:p.x,y:p.y,vx:0,vy:0,
        speed:attack?.projectileSpeed??projectile.speed,radius:attack?.projectileRadius??(flurry?projectile.empoweredRadius:projectile.radius),damage:hit.damage,
        resolveDamage:attack?.resolveDamage?(t)=>attack.resolveDamage!(t)*critScale:undefined,critical:hit.critical,dmgType:'physical',sourceTag:'aa',onHit:(t,dealt)=>{attack?.onHit?.(t,dealt);if(dealt>0&&currentLife())heroKitFor(p.championId)?.onAttackHit?.(ctx,p,t,hit.critical);}});
    }else{
      const raw=attack?.resolveDamage?attack.resolveDamage(target)*critScale:hit.damage;
      const dealt=applyDamage(ctx,p,target,raw,'physical','aa',hit.critical);
      if(currentLife())attack?.onHit?.(target,dealt);if(dealt>0&&currentLife())heroKitFor(p.championId)?.onAttackHit?.(ctx,p,target,hit.critical);
    }
  }

export function findAutoTargetForPlayer(ctx: GameRoom, p: PlayerEntity, range: number): CombatUnit | null {
    const enemyTeam = p.team === 'blue' ? 'red' : 'blue';
    let best: CombatUnit | null = null;
    let bestScore = Infinity;
    for (const u of ctx.getTeamUnits(enemyTeam)) {
      if (!u.alive) continue;
      if (u.kind === 'player' && !ctx.isEnemyVisibleToTeam(u, p.team)) continue;
      if(u.kind==='structure'&&getStructureInvulnerable(ctx,u))continue;
      const d = Math.hypot(u.x - p.x, u.y - p.y);
      if (d <= range + u.radius) {
        const priority = u.kind === 'player' ? 0 : u.kind === 'minion' ? 100 : 200;
        const score = priority + d;
        if (score < bestScore) {
          bestScore = score;
          best = u;
        }
      }
    }
    return best;
  }
