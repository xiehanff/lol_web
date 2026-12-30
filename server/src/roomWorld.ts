import {projectileLaunch,recordProjectileEnd,snapshotProjectile} from './projectileTimeline.js';
import {tickAsSlows,tickSlows} from './timedEffects.js';
import {
  COMBAT_TUNING, WORLD_COMBAT,
  MINION_BALANCE, MINION_WAVES, resourceTypeOf, VAYNE_Q, VAYNE_E
} from './champions.js';
import {
  applyCC,
  applyDamage,
  applySummonDamage,
  applyHeal,
  applyVayneWStack,
  getStructureInvulnerable
} from './combat.js';
import {
  BLUE_FOUNTAIN,
  MINION_SPAWN_X,
  RELIC_HEAL_DELAY,
  RELIC_HEAL_RADIUS,
  RELIC_PICKUP_RADIUS,
  RELIC_RESPAWN,
  WORLD_W
} from './constants.js';
import {isUntargetable} from './heroKits.js';
import {canTurretTarget} from './worldVisibility.js';
import {withFollowEpoch} from './skillFollow.js';
import {advanceCharm} from './charm.js';
import { separateMinions } from './physics.js';
import type {
  Team, MinionKind
} from './protocol.js';
import {
  startKnockback,
  updateUnitKnockback,
  walkToward
} from './skills.js';
import type {
  CombatUnit,
  MinionEntity,
  ProjectileEntity
} from './types.js';

import {emitBraumBlock,findBraumIntercept,withProjectileDirection} from './braumDefense.js';

import type { GameRoom } from './gameRoom.js';

export function spawnMinionWave(ctx: GameRoom): void {
    const wave=MINION_WAVES;
    ctx.waveCount++;
    const row=(kind:MinionKind,n:number,ox:number)=>Array.from({length:n},(_,i)=>({kind,ox,oy:(i-(n-1)/2)*wave.rowSpacing}));
    const waveConfigs=[...row('melee',wave.meleeCount,wave.meleeOffsetX),...row('caster',wave.casterCount,-wave.casterOffsetX)];
    if(ctx.waveCount%wave.cannonEvery===0)waveConfigs.push({kind:'cannon',ox:-wave.cannonOffsetX,oy:wave.cannonOffsetY});
    for (const team of ['blue', 'red'] as Team[]) {
      const enemyTeam=team==='blue'?'red':'blue';
      const configs=ctx.structures.get(enemyTeam+'_inhibitor')?.alive===false
        ?[...waveConfigs,{kind:'super' as const,ox:wave.superOffsetX,oy:wave.superOffsetY}]:waveConfigs;
      const baseX = team === 'blue' ? MINION_SPAWN_X : WORLD_W-MINION_SPAWN_X;
      const dir = team === 'blue' ? 1 : -1;
      for (const wc of configs) {
        const stats=MINION_BALANCE[wc.kind];
        const id = `m_${ctx.nextEntityId++}`;
        const m: MinionEntity = {
          kind: 'minion',
          id,
          team,
          minionType: wc.kind,
          x: baseX + wc.ox * dir,
          y: BLUE_FOUNTAIN.spawnY + wc.oy,
          z: 0,
          radius: stats.radius,
          facing: team === 'blue' ? 0 : Math.PI,
          hp: stats.hp,
          maxHp: stats.hp,
          ad: stats.ad,
          armor: stats.armor,
          mr: stats.mr,
          range: stats.range,
          as: stats.as,
          ms: stats.ms,
          attackTimer: 0,
          rootRemaining:0,
          aaCooldown: 0,
          alive: true,
          ccHardType: null,
          ccHardRemaining: 0,
          slowPct: 0,
          slowRemaining: 0,
          asSlowPct: 0,
          asSlowRemaining: 0,
          armorShredRemaining: 0,
          knockback: null,
          vayneWStacksBy: new Map(),
          viWStacksBy: new Map(),
          recentDamagers: new Map(),
        };
        ctx.minions.set(id, m);
      }
    }
  }

export function updateRelics(ctx: GameRoom, dt: number): void {
    for (const r of ctx.relics) {
      if (r.healingActive) {
        r.healTimer -= dt;
        if (r.healTimer <= 0) {
          r.healingActive = false;
          r.healTimer = 0;
          r.respawnTimer = RELIC_RESPAWN;
          // Heal all alive champions within radius
          for (const p of ctx.players.values()) {
            if (!p.joined || !p.alive || p.trainingDummy) continue;
            if (Math.hypot(p.x - r.x, p.y - r.y) <= RELIC_HEAL_RADIUS) {
              const missing = Math.max(0, p.stats.maxHp - p.hp);
              const healAmt = p.stats.maxHp * WORLD_COMBAT.relic.aoeHpRatio + missing * WORLD_COMBAT.relic.aoeMissingHpRatio;
              applyHeal(ctx, p, healAmt);
              if(resourceTypeOf(p.championId)!=='rage')p.mp = Math.min(p.stats.maxMp, p.mp + p.stats.maxMp * WORLD_COMBAT.relic.aoeMpRatio);
            }
          }
        }
        continue;
      }

      if (!r.available) {
        r.respawnTimer -= dt;
        if (r.respawnTimer <= 0) {
          r.available = true;
          r.respawnTimer = 0;
        }
        continue;
      }

      // Check trigger by any alive champion
      // Closest eligible player wins a same-tick contest, with a stable tie-break.
      const winner = [...ctx.players.values()].filter(p => p.joined && p.alive && !p.trainingDummy)
        .map(p => ({p,distance:Math.hypot(p.x-r.x,p.y-r.y)}))
        .filter(c => c.distance <= RELIC_PICKUP_RADIUS)
        .sort((a,b)=>a.distance-b.distance || a.p.id.localeCompare(b.p.id))[0]?.p;
      if (winner) {
        r.available = false;
        r.healingActive = true;
        r.healTimer = RELIC_HEAL_DELAY;
        r.healTriggerTeam = winner.team;
        applyHeal(ctx, winner, winner.stats.maxHp * WORLD_COMBAT.relic.pickupHpRatio);
        if(resourceTypeOf(winner.championId)!=='rage')winner.mp = Math.min(winner.stats.maxMp, winner.mp + winner.stats.maxMp * WORLD_COMBAT.relic.pickupMpRatio);
      }
    }
  }

export function updateMinions(ctx: GameRoom, dt: number): void {
    for (const m of ctx.minions.values()) {
      if (!m.alive) continue;
      const summoner=m.summon?ctx.players.get(m.summon.ownerId):undefined;
      if(m.summon){
        m.summon.remaining-=dt;
        if(m.summon.remaining<=0||!summoner){ctx.minions.delete(m.id);continue;}
        m.summon.auraTimer+=dt;
        if(m.summon.auraTimer>=COMBAT_TUNING.summonAuraTickSeconds){
          const elapsed=m.summon.auraTimer;m.summon.auraTimer=0;
          const enemyTeam=m.team==='blue'?'red':'blue';
          for(const target of ctx.getTeamUnits(enemyTeam)){
            if(!m.alive||ctx.minions.get(m.id)!==m)break;
            if(target.kind!=='structure'&&target.alive&&Math.hypot(target.x-m.x,target.y-m.y)<=m.summon.auraRadius+target.radius)
              applySummonDamage(ctx,summoner,m,target,m.summon.auraDps*elapsed,'magic');
          }
          if(!m.alive||ctx.minions.get(m.id)!==m)continue;
        }
      }
      m.rootRemaining=Math.max(0,m.rootRemaining-dt);
      m.blindRemaining=Math.max(0,(m.blindRemaining??0)-dt);
      m.attackTimer = Math.max(0,m.attackTimer-dt);
      if (m.aaCooldown > 0) m.aaCooldown = Math.max(0, m.aaCooldown - dt);
      tickSlows(m,dt);
      tickAsSlows(m,dt);
      if (m.armorShredRemaining > 0) m.armorShredRemaining = Math.max(0, m.armorShredRemaining - dt);
      for (const [k, v] of m.viWStacksBy.entries()) {
        v.timer -= dt;
        if (v.timer <= 0) m.viWStacksBy.delete(k);
      }

      const hadHardControl=m.ccHardRemaining>0;
      if(hadHardControl){
        m.ccHardRemaining=Math.max(0,m.ccHardRemaining-dt);
        if(m.ccHardRemaining<=0)m.ccHardType=null;
      }
      if(advanceCharm(ctx,m,dt))continue;
      if(m.knockback){updateUnitKnockback(ctx,m,dt);continue;}
      m.z=m.ccHardType==='knockup'?Math.sin(m.ccHardRemaining*5)*16+8:0;
      if(hadHardControl)continue;

      const enemyTeam = m.team === 'blue' ? 'red' : 'blue';
      let target: CombatUnit | null = null;
      let bestDist = Infinity;
      for (const u of ctx.getTeamUnits(enemyTeam)) {
        if (!u.alive) continue;
        if (u.kind === 'player' && !ctx.isEnemyVisibleToTeam(u, m.team)) continue;
        const d = Math.hypot(u.x - m.x, u.y - m.y);
        // Keep the wave on the lane: minions first, then a nearby champion or structure.
        // Do not chase champions across the bridge while opposing minions are nearby.
        const {acquireRange,championAcquirePadding,nonPriorityPenalty}=WORLD_COMBAT.minionAi;
        const acquire = u.kind === 'player' && !m.summon ? Math.min(acquireRange,m.range + u.radius + championAcquirePadding) : acquireRange;
        if (u.kind === 'structure' && getStructureInvulnerable(ctx,u)) continue;
        const adj = d + (m.summon?(u.kind==='player'?0:nonPriorityPenalty):(u.kind === 'minion' ? 0 : nonPriorityPenalty));
        if (d <= acquire && adj < bestDist) {
          bestDist = adj;
          target = u;
        }
      }

      if (target) {
        const dist = Math.hypot(target.x - m.x, target.y - m.y);
        m.facing = Math.atan2(target.y - m.y, target.x - m.x);
        if (dist <= m.range + target.radius) {
          if (m.aaCooldown <= 0) {
            const effAs = m.as * (m.asSlowRemaining > 0 ? Math.max(WORLD_COMBAT.minionAi.minSlowMultiplier, 1 - m.asSlowPct) : 1);
            m.aaCooldown = 1 / effAs;
            m.attackTimer = MINION_BALANCE[m.minionType].animationSeconds;
            if((m.blindRemaining??0)>0){ctx.emitEffect({kind:'text',x:m.x,y:m.y-35,text:'未命中',color:'#f5dda0'});continue;}
            if (m.minionType === 'melee'||m.minionType==='super') {
              if(summoner)applySummonDamage(ctx,summoner,m,target,m.ad,'physical');
              else applyDamage(ctx,m,target,m.ad,'physical','minion');
            } else {
              ctx.projectiles.push({
                id: `proj_${ctx.nextEntityId++}`,
                kind: 'minion_shot',
                visual:m.minionType==='cannon'?'cannon_shot':undefined,
                team: m.team,
                ownerId: m.id,
                ownerColor: m.team === 'blue' ? '#60a5fa' : '#f87171',
                targetId: target.id,
                x: m.x,
                y: m.y,
                vx: 0,
                vy: 0,
                speed: MINION_BALANCE[m.minionType].projectileSpeed,
                radius: MINION_BALANCE[m.minionType].projectileRadius,
                damage: m.ad,
                dmgType: 'physical',
                sourceTag: 'minion',
              });
            }
          }
          continue;
        }
        if(m.rootRemaining>0)continue;
        const effMs = m.ms * (m.slowRemaining > 0 ? Math.max(WORLD_COMBAT.minionAi.minSlowMultiplier, 1 - m.slowPct) : 1);
        const step = Math.min(effMs * dt, dist);
        const clamped = walkToward(ctx,m.x,m.y,target.x,target.y,m.radius,step,target.kind==='structure'?target.id:undefined);
        m.x = clamped.x;
        m.y = clamped.y;
      } else {
        // March along bridge centerline toward enemy Nexus
        if(m.rootRemaining>0)continue;
        const goalX = summoner?.x??ctx.structures.get(enemyTeam+'_nexus')!.x;
        const goalY = summoner?.y??BLUE_FOUNTAIN.spawnY;
        const dx = goalX - m.x;
        const dy = goalY - m.y;
        const dist = Math.hypot(dx, dy);
        if (dist > 10) {
          const effMs = m.ms * (m.slowRemaining > 0 ? Math.max(WORLD_COMBAT.minionAi.minSlowMultiplier, 1 - m.slowPct) : 1);
          const step = Math.min(effMs * dt, dist);
          const next=walkToward(ctx,m.x,m.y,goalX,goalY,m.radius,step);
          m.x=next.x;m.y=next.y;
          m.facing = Math.atan2(dy, dx);
        }
      }
    }

    separateMinions(ctx,[...ctx.minions.values()]);
  }

export function updateStructures(ctx: GameRoom, dt: number): void {
    for (const s of ctx.structures.values()) {
      if (!s.alive || s.structureType !== 'turret') continue;
      if (s.aaCooldown > 0) s.aaCooldown = Math.max(0, s.aaCooldown - dt);

      const enemyTeam = s.team === 'blue' ? 'red' : 'blue';

      // Validate current target
      let target = s.targetId ? ctx.getUnit(s.targetId) : null;
      if (!canTurretTarget(s,target)) {
        target = null;
        s.targetId = null;
        // Breaking aggro resets damage ramp even if the same hero re-enters.
        s.rampTargetId = null;s.rampStacks = 0;
      }

      // Acquire new target: minions first, then champions
      if (!target) {
        let bestMinion: CombatUnit | null = null;
        let bestMinionD = Infinity;
        let bestChamp: CombatUnit | null = null;
        let bestChampD = Infinity;
        for (const u of ctx.getTeamUnits(enemyTeam)) {
          if (!canTurretTarget(s,u)) continue;
          const d = Math.hypot(u.x - s.x, u.y - s.y);
          if (u.kind === 'minion' && d < bestMinionD) {
            bestMinionD = d;
            bestMinion = u;
          } else if (u.kind === 'player' && d < bestChampD) {
            bestChampD = d;
            bestChamp = u;
          }
        }
        target = bestMinion ?? bestChamp;
        s.targetId = target ? target.id : null;
      }

      if (s.rampTargetId && s.rampTargetId!==target?.id){s.rampTargetId=null;s.rampStacks=0;}
      if (target && s.aaCooldown <= 0) {
        s.aaCooldown = 1 / s.as;
        let dmg = s.ad;
        if (target.kind === 'player') {
          if (s.rampTargetId === target.id) {
            s.rampStacks = Math.min(WORLD_COMBAT.turretCombat.rampMaxStacks, s.rampStacks + 1);
          } else {
            s.rampTargetId = target.id;
            s.rampStacks = 0;
          }
          dmg *= 1 + s.rampStacks * WORLD_COMBAT.turretCombat.rampPerStackPct;
        } else {
          s.rampTargetId = null;
          s.rampStacks = 0;
        }
        ctx.projectiles.push({
          id: `proj_${ctx.nextEntityId++}`,
          kind: 'turret_shot',
          team: s.team,
          ownerId: s.id,
          ownerColor: s.team === 'blue' ? '#93c5fd' : '#fca5a5',
          targetId: target.id,
          x: s.x,
          y: s.y - 38,
          vx: 0,
          vy: 0,
          speed: WORLD_COMBAT.turretCombat.projectileSpeed,
          radius: WORLD_COMBAT.turretCombat.projectileRadius,
          damage: dmg,
          dmgType: 'physical',
          sourceTag: 'turret',
        });
      }
    }
  }

export function updateProjectiles(ctx: GameRoom, dt: number): void {
    const keep: ProjectileEntity[] = [];
    for (const pr of ctx.projectiles) {
      const original = ctx.getUnit(pr.targetId);
      if(!pr.visualLaunch){const caster=ctx.getUnit(pr.ownerId);pr.visualLaunch=projectileLaunch(ctx,pr.x,pr.y,!!caster&&Math.hypot(pr.x-caster.x,pr.y-caster.y)<=caster.radius,original?Math.atan2(original.y-pr.y,original.x-pr.x):undefined,original?Math.hypot(original.x-pr.x,original.y-pr.y):undefined,caster?.kind==='player'?caster.championId:undefined,original?.kind,caster);}
      if (!original || !original.alive||(original.kind==='player'&&isUntargetable(original))) {
        recordProjectileEnd(ctx,snapshotProjectile(pr));continue;
      }
      const dx = original.x - pr.x;
      const dy = original.y - pr.y;
      const dist = Math.hypot(dx, dy);
      const step = pr.speed * dt;
      const contact=Math.max(0,dist-original.radius*COMBAT_TUNING.projectileContactRadiusFactor-pr.radius);
      const ux=dist>1e-6?dx/dist:0,uy=dist>1e-6?dy/dist:0;
      const intercept=pr.kind!=='turret_shot'&&dist>1e-6
        ?findBraumIntercept(ctx,pr.team,pr.x,pr.y,ux,uy,Math.min(step,contact),pr.radius):undefined;
      const target=intercept?.target??original;
      if(intercept){
        pr.x+=ux*intercept.distance;pr.y+=uy*intercept.distance;
        emitBraumBlock(ctx,pr.x,pr.y,pr.radius);
      }
      if (intercept||contact<=step) {
        // Capture exact visual contact, without moving the damage/collision origin.
        recordProjectileEnd(ctx,{...snapshotProjectile(pr),vx:ux*pr.speed,vy:uy*pr.speed},intercept?pr.x:pr.x+ux*contact,intercept?pr.y:pr.y+uy*contact);
        // Projectile hit!
        const owner = ctx.getUnit(pr.ownerId);
        let dealt=0;
          const impact=()=>withProjectileDirection(target,ux,uy,()=>{
            const rawDamage=pr.resolveDamage?pr.resolveDamage(target):pr.damage;
            dealt=applyDamage(ctx,owner,target,rawDamage,pr.dmgType,pr.sourceTag,pr.critical);
            if(owner?.kind==='player')pr.onHit?.(target,dealt);
          });
        if(owner?.kind==='player')withFollowEpoch(owner,pr.followEpoch??null,impact);else impact();

        if (owner && owner.kind === 'player') {
          const currentLife=owner.alive&&(!pr.ownerLife||pr.ownerLife===owner.heroState);
          // Only same-life, actual AA impacts on enemy heroes reduce running Q.
            // A Q awaiting its enhanced shot never earns an early refund.
            if(currentLife&&pr.ownerLife===owner.heroState&&pr.kind==='vayne_aa'&&pr.sourceTag==='aa'
              &&owner.championId==='vayne'&&owner.ranks.Q>0&&!owner.vayneQWaitingCd
              &&target.kind==='player'&&target.team!==owner.team&&dealt>0){
              owner.cooldowns.Q=Math.max(0,owner.cooldowns.Q-VAYNE_Q.championHitRefund);
            }
            if (pr.applyVayneW&&currentLife) {
            applyVayneWStack(ctx, owner, target);
          }
          if (pr.kind === 'vayne_e' && pr.vayneEKnockback && target.alive &&
              applyCC(ctx,target,'knockback',pr.vayneEKnockback/VAYNE_E.knockbackSpeed,0,owner.id)) {
            startKnockback(
              ctx,
              target,
              pr.x,
              pr.y,
              pr.vayneEKnockback,
              true,
              pr.vayneEBonusDmg ?? 0,
              owner.id
            );
          }
          if (pr.kind === 'malphite_q' && pr.malphiteQSlow && pr.malphiteQDuration) {
            if(dealt>0)ctx.emitEffect({kind:'hero_area',visual:'malphite_q_hit',x:target.x,y:target.y-(target.kind==='minion'?14:40),radius:target.radius,color:'#e0ad72'},target.kind==='player'?{subjectId:target.id}:undefined);
            applyCC(ctx, target, 'slow', pr.malphiteQDuration, pr.malphiteQSlow, owner.id);
            if(currentLife&&(owner.hasteRemaining<=0||pr.malphiteQSlow>=owner.hastePct)){owner.hastePct=pr.malphiteQSlow;owner.hasteRemaining=pr.malphiteQDuration;}
          }
        }
        continue;
      }

      pr.vx = (dx / dist) * pr.speed;
      pr.vy = (dy / dist) * pr.speed;
      pr.x += (dx / dist) * step;
      pr.y += (dy / dist) * step;
      keep.push(pr);
    }
    ctx.projectiles = keep;
  }
