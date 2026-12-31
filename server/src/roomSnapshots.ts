import {instantArtCast} from './instantArtCast.js';
import {canTurretTarget} from './worldVisibility.js';
import {projectileEnds,projectileForTeam,snapshotProjectile,pendingProjectileEnds,markProjectileEndsSent} from './projectileTimeline.js';
import {castBlocksWalking,preservesWalkOnCast} from './castMobility.js';
import {respawnSeconds} from './respawnSchedule.js';
import {visibleEffectsForTeam} from './effectVisibility.js';
import {BRAUM_PASSIVE_MAX_STACKS,braumStacksFor} from './braumPassive.js';
import {canSendSnapshot,sendPacket,sendRawPacket} from './socketDelivery.js';
import {hasLeeQMark} from './leesinSkills.js';
import {remoteSummonerSnapshot,summonerSnapshot,hasSummonerMark} from './summonerSpells.js';
import {cachedScoreboardJson,remotePlayerSnapshot} from './snapshotSerialize.js';
import { WebSocket } from 'ws';
import {buildStatuses} from './statusState.js';
import {
  MALPHITE_P,MALPHITE_W,VAYNE_Q,COMBAT_TUNING,
  MINION_BALANCE,
  VI_E,
  VI_P,
  VI_Q,
  XP_TO_NEXT,
  basicAttackOf,resourceTypeOf,
  canLevelUpSkill,
  getSkillGeometry
} from './champions.js';
import {
  getStructureInvulnerable,
  getTotalShield, getMagicShield,
  hasMalphiteShield,
  hasViShield,
  isMinionExecutable
} from './combat.js';
import {
  RELIC_HEAL_RADIUS,
  RELIC_PICKUP_RADIUS
} from './constants.js';
import type {
  SnapshotMinion,
  SnapshotPlayer,
  SnapshotSkillState
} from './protocol.js';
import {
  getSkillManaCost, markedCastRange,
  getSkillMaxCd
} from './skills.js';
import type {
  PlayerEntity
} from './types.js';

import {cooldownSeconds,cooldownReductionPct,growthPoints} from './growthStats.js';
import {heroKitFor,isUntargetable} from './heroKits.js';
import {abilitySnapshot} from './heroRuntime.js';
import type { GameRoom } from './gameRoom.js';

export function buildSkillState(ctx: GameRoom, p: PlayerEntity, skill: 'Q' | 'W' | 'E' | 'R'): SnapshotSkillState {
    const rank = p.ranks[skill];
    const base: SnapshotSkillState = {
      rank,
      ...(preservesWalkOnCast(p.championId,skill)?{moveWhileCasting:true}:{}),
      geometry: getSkillGeometry(p.championId, skill),
      markedCast: markedCastRange(p,skill,ctx.time),
      cd: Number(p.cooldowns[skill].toFixed(2)),
      maxCd: Number(getSkillMaxCd(p, skill).toFixed(2)),
      manaCost: getSkillManaCost(p, skill),
      canLevelUp: canLevelUpSkill(p.level, p.ranks, p.skillPoints, skill),
    };
    if (p.championId === 'vayne') {
      if (skill === 'Q') {
        base.active = p.vayneQEmpowered;
        base.activeTimer = p.vayneQEmpowerTimer;
        base.activeDuration = VAYNE_Q.empowerDuration;
        base.waitingConsume = p.vayneQWaitingCd;
      } else if (skill === 'R') {
        base.active = p.vayneRRemaining > 0;
        base.activeTimer = p.vayneRRemaining;
        base.activeDuration = p.vayneRMaxDuration;
      }
    } else if (p.championId === 'malphite') {
      if (skill === 'W') {
        base.active = p.malphiteWActiveTimer > 0;
        base.activeTimer = p.malphiteWActiveTimer;
        base.activeDuration = MALPHITE_W.duration;
      }
    } else if (p.championId === 'vi') {
      if (skill === 'Q') {
        base.active = p.viQCharging;
        if(p.viQCharging){
          base.activeTimer=Math.max(0,VI_Q.maxChargeTime-p.viQChargeElapsed);
          base.activeDuration=VI_Q.maxChargeTime;
        }
      } else if (skill === 'E') {
        base.charges = p.viECharges;
        base.maxCharges = VI_E.maxCharges;
        base.cd = Number(p.viERechargeTimer.toFixed(2));
        base.active = p.viEEmpowered;
        base.activeTimer = p.viEEmpowerTimer;
        base.activeDuration = VI_E.empowerDuration;
      }
    }
    const result={...base,...heroKitFor(p.championId)?.skillState?.(p,skill)};
    if(!p.alive||!result.active||!(result.activeTimer&&result.activeTimer>0)||!(result.activeDuration&&result.activeDuration>0)){
      delete result.activeDuration;
    }else{
      result.activeTimer=Number(result.activeTimer.toFixed(3));
    }
    return {...result,cd:Number((result.waitingConsume&&result.active?result.cd:cooldownSeconds(p,result.cd)).toFixed(2)),maxCd:Number(cooldownSeconds(p,result.maxCd).toFixed(2))};
  }

export function broadcastSnapshots(ctx: GameRoom): void {
    const structuresSnap = Array.from(ctx.structures.values()).map((s) => ({
      id: s.id,
      team: s.team,
      kind: s.structureType,
      x: Math.round(s.x),
      y: Math.round(s.y),
      radius: s.radius,
      range: s.range,
      hp: Math.round(s.hp),
      maxHp: s.maxHp,
      alive: s.alive,
      invulnerable: getStructureInvulnerable(ctx, s),
      targetId: s.targetId&&canTurretTarget(s,ctx.getUnit(s.targetId))?s.targetId:null,
    }));

    const minionsSnap:SnapshotMinion[] = Array.from(ctx.minions.values()).map((m) => ({
      id: m.id,
      team: m.team,
      kind: m.minionType,
      summon: m.summon?'tibbers' as const:undefined,
      summonRemaining:m.summon?.remaining,
      summonAuraRadius:m.summon?.auraRadius,
      radius: m.radius,
      x: Number(m.x.toFixed(2)),
      y: Number(m.y.toFixed(2)),
      z: Number(m.z.toFixed(2)),
      hp: Math.round(m.hp),
      maxHp: m.maxHp,
      facing: Number(m.facing.toFixed(2)),
      armor: m.armor,
      statuses:buildStatuses(m),
      ccType:m.ccHardType??(m.charm?'charm':m.rootRemaining>0?'root' as const:null),
      ccRemaining:m.ccHardType?m.ccHardRemaining:m.charm?.remaining??m.rootRemaining,
      attackProgress: 1-m.attackTimer/MINION_BALANCE[m.minionType].animationSeconds,
      armorShredded: Number(m.armorShredRemaining.toFixed(1)),
      vayneWStacksBy: Object.fromEntries(m.vayneWStacksBy),
      viWStacksBy: Object.fromEntries(
        Array.from(m.viWStacksBy.entries()).map(([k, v]) => [k, v.count])
      ),
    }));
    const minionBaseJson=minionsSnap.map(m=>JSON.stringify(m));

    const relicsSnap = ctx.relics.map((r) => ({
      id: r.id,
      x: r.x,
      y: r.y,
      available: r.available,
      respawnIn: Math.ceil(r.respawnTimer),
      healingActive: r.healingActive,
      healTimer: Number(r.healTimer.toFixed(2)),
      healRadius: RELIC_HEAL_RADIUS,
      pickupRadius: RELIC_PICKUP_RADIUS,
    }));

    const projectilesSnap=ctx.projectiles.map(snapshotProjectile);
    const ended=ctx.matchState==='ended';
    const projectilesByTeam={blue:projectilesSnap.map(pr=>projectileForTeam(pr,'blue',ended)),red:projectilesSnap.map(pr=>projectileForTeam(pr,'red',ended))};
    const ends=projectileEnds(ctx);

    const joinedPlayers = Array.from(ctx.players.values()).filter((x) => x.joined);
    const scoreboard=joinedPlayers.filter(p=>!p.trainingDummy).map(p=>({
      id:p.id,username:p.username,championId:p.championId,championName:p.championName,team:p.team,themeColor:p.themeColor,
      level:p.level,kills:p.kills,deaths:p.deaths,assists:p.assists,turretKills:p.turretKills,turretAssists:p.turretAssists,
      growthPoints:growthPoints(p),cs:p.cs,cannonCs:p.cannonCs,damageDealt:Math.round(p.damageDealt),
    }));
    const scoreboardKey=scoreboard.map(r=>`${r.id}:${r.username}:${r.championId}:${r.team}:${r.level}:${r.kills}:${r.deaths}:${r.assists}:${r.turretKills}:${r.turretAssists}:${r.growthPoints}:${r.cs}:${r.cannonCs}:${r.damageDealt}`).join('|');
    const scoreboardJson=cachedScoreboardJson(ctx,scoreboard,scoreboardKey);
    const structuresJson=JSON.stringify(structuresSnap);
    const relicsJson=JSON.stringify(relicsSnap);
    const playersNeeded = Math.max(1, Math.ceil(joinedPlayers.filter(p=>!p.trainingDummy&&p.ws.readyState===WebSocket.OPEN).length / 2));
    const effectsByTeam = {blue:visibleEffectsForTeam(ctx,'blue'),red:visibleEffectsForTeam(ctx,'red')};
    const abilitiesByTeam={blue:abilitySnapshot(ctx,'blue'),red:abilitySnapshot(ctx,'red')};
    const projectilesJsonByTeam={
      blue:JSON.stringify([...projectilesByTeam.blue,...abilitiesByTeam.blue.projectiles]),
      red:JSON.stringify([...projectilesByTeam.red,...abilitiesByTeam.red.projectiles]),
    };
    const zonesJsonByTeam={blue:JSON.stringify(abilitiesByTeam.blue.zones),red:JSON.stringify(abilitiesByTeam.red.zones)};
    const effectsJsonByTeam={blue:JSON.stringify(effectsByTeam.blue),red:JSON.stringify(effectsByTeam.red)};
    const teamRoster={blue:joinedPlayers.filter(p=>p.alive&&p.team==='blue'),red:joinedPlayers.filter(p=>p.alive&&p.team==='red')};
    // Build each player's full DTO once for self-view, and a trimmed JSON
    // representation once for remote viewers without private marks/stacks.
    const fullPlayers=new Map<string,SnapshotPlayer>();
    const remotePlayers=new Map<string,{dto:SnapshotPlayer;json:string}>();

    for (const viewer of ctx.players.values()) {
      if (!viewer.joined||viewer.ws.readyState !== WebSocket.OPEN) continue;
      // Avoid even building personalised stale state for a congested client.
      // WS is ordered/reliable on a live connection. Critical one-shot events
      // have their own packet when the disposable state frame is skipped.
      if(!canSendSnapshot(viewer.ws)){
        const visibleEffects=effectsByTeam[viewer.team];
        if(visibleEffects.length)sendPacket(viewer.ws,{type:'battle_effects',tick:ctx.tick,effects:visibleEffects});
        continue;
      }
      const viewerTeam = viewer.team;
      const teamPlayers=teamRoster[viewerTeam];
      const unsentEnds=pendingProjectileEnds(ctx,viewer.ws,ends);
      const visibleEnds=unsentEnds.map(pr=>projectileForTeam(pr,viewerTeam,ended));
      const marked=(id:string)=>{const target=ctx.getUnit(id);if(!target?.alive)return {};const kinds=new Set<string>();
        if(teamPlayers.some(p=>hasSummonerMark(p,id)))kinds.add('snowball');
        if(teamPlayers.some(p=>hasLeeQMark(p,id)))kinds.add('leesin');
        if(viewer.alive&&((viewer.heroMarks.get(id)??0)>ctx.time||(viewer.heroTarget===id&&(viewer.heroState.challengeRemaining??0)>0)))kinds.add(viewer.championId==='leesin'?'leesin_e':viewer.championId);
        if(teamPlayers.some(p=>p.championId==='leona'&&(p.heroMarks.get(id)??0)>ctx.time))kinds.add('leona');
        const list=[...kinds],braumStacks=braumStacksFor(target,viewerTeam,ctx.time);
        return {...(list.length?{heroMark:list[0],heroMarks:list}:{}),...(braumStacks?{braumStacks,braumMaxStacks:BRAUM_PASSIVE_MAX_STACKS}:{})};};

      const visiblePlayersJson: string[] = [];
      for (const p of joinedPlayers) {
        // Respect Vayne R+Q invisibility & bush stealth strictly on the server!
        const visible = ctx.matchState==='ended' || p.id === viewer.id || ctx.isEnemyVisibleToTeam(p, viewerTeam,true);
        if (!visible && p.alive) continue;
        const isSelf=p.id===viewer.id;
        let full=fullPlayers.get(p.id);
        let remote=remotePlayers.get(p.id);
        if(!full){
        const extraPassive=heroKitFor(p.championId)?.passive?.(p);
        const passiveMaxCd =
          p.championId === 'malphite'
            ? MALPHITE_P.getRechargeTime(p.level)
            : p.championId === 'vi'
              ? VI_P.getCd(p.level)
              : 0;
        const passiveCd =
          p.championId === 'malphite'
            ? p.malphitePassiveTimer
            : p.championId === 'vi'
              ? p.viPassiveCd
              : 0;

        full={
          id: p.id, trainingDummy:!!p.trainingDummy,
          username: p.username,
          championId: p.championId,
          championName: p.championName,
          team: p.team,
          themeColor: p.themeColor,
          x: Number(p.x.toFixed(2)),
          y: Number(p.y.toFixed(2)),
          z: Number(p.z.toFixed(2)),
          facing: Number(p.facing.toFixed(2)),
          anim: p.anim,
          radius: p.radius,
          animTimer: p.animTimer,
          ranged:!!basicAttackOf(p.championId).projectile,untargetable:isUntargetable(p),resourceType:resourceTypeOf(p.championId),deathVisual:!p.alive&&!p.trainingDummy&&p.respawnTimer>respawnSeconds(p.level)-2,
          attackEmpowered:p.anim==='attack'&&p.animTimer>0?!!p.aaEmpoweredSnapshot:undefined,
          talonAttackArt:p.championId==='talon'&&p.alive&&p.anim==='attack'?{
            normalTick:p.heroState.talonNormalHitTick,preQTick:p.heroState.talonPreQNormalTick,qTick:p.heroState.talonQHitTick,recoveryUntilTick:p.heroState.talonQRecoveryUntilTick
          }:undefined,
          attackPhase: p.anim === 'attack' && p.animTimer > 0 ? (p.aaWindup > 0 ? 'windup' : p.animTimer > basicAttackOf(p.championId).animationSeconds*.32 ? 'attack' : 'recover') : undefined,
          castSkill: p.anim === 'cast' ? p.castSkill : undefined,
          dashKind: p.dash?.kind,
          tryndESpin:p.championId==='tryndamere'&&p.dash?.kind==='hero_dash'&&!p.dash.targetId||undefined,
          ...(p.championId==='leesin'&&p.dash?.kind==='hero_dash'?{leeArtAction:p.heroState.leeArtDash===2?'dashW' as const:'dashQ' as const}:p.championId==='leesin'&&p.anim==='cast'&&p.castSkill==='E'&&p.heroState.leeArtE===2?{leeArtAction:'castE2' as const}:{}),
          dashAngle: p.dash ? (p.dash.targetId ? p.facing : Math.atan2(p.dash.dirY,p.dash.dirX)) : undefined,
          dashProgress: p.dash ? Math.min(1,p.dash.traveled / Math.max(1,p.dash.maxDist)) : undefined,
          hp: Math.round(p.hp),
          maxHp: p.stats.maxHp,
          shield: Math.round(getTotalShield(p)),magicShield:Math.round(getMagicShield(p)),statuses:buildStatuses(p),summonerSpells:p.trainingDummy?undefined:summonerSnapshot(p),
          mp: Math.round(p.mp),
          maxMp: p.stats.maxMp,
          level: p.level,
          xp: Math.round(p.xp),
          xpToNext: XP_TO_NEXT[p.level] ?? 0,
          skillPoints: p.skillPoints,
          kills: p.kills,
          deaths: p.deaths,
          assists: p.assists,
          turretKills:p.turretKills,turretAssists:p.turretAssists,growthPoints:growthPoints(p),
          cs: p.cs,cannonCs:p.cannonCs,
          damageDealt: Math.round(p.damageDealt),
          alive: p.alive,
          respawnIn: Number(p.respawnTimer.toFixed(1)),
          stats: {
            ad: Math.round(p.stats.ad),
            baseAd: Math.round(p.stats.baseAd),
            bonusAd: Math.round(p.stats.bonusAd),
            armor: Math.round(p.stats.armor),
            mr: Math.round(p.stats.mr),
            as: Number(p.stats.as.toFixed(2)),
            ms: Math.round(p.stats.ms),
            range: p.stats.range,
            critChancePct:p.stats.critChancePct,abilityHaste:p.stats.abilityHaste,skillAmpPct:p.stats.skillAmpPct,cooldownReductionPct:cooldownReductionPct(p),
          },
          skills: {
            Q: ctx.buildSkillState(p, 'Q'),
            W: ctx.buildSkillState(p, 'W'),
            E: ctx.buildSkillState(p, 'E'),
            R: ctx.buildSkillState(p, 'R'),
            passiveCd: Number(Math.max(0, extraPassive?.cd??passiveCd).toFixed(1)),
            passiveMaxCd: Number((extraPassive?.maxCd??passiveMaxCd).toFixed(1)),
            passiveStacks:extraPassive?.stacks,passiveMaxStacks:extraPassive?.maxStacks,
            passiveTimer:extraPassive?.timer===undefined?undefined:Number(Math.max(0,extraPassive.timer).toFixed(3)),passiveBonusDamage:extraPassive?.bonusDamage===undefined?undefined:Math.round(extraPassive.bonusDamage),passiveBonusRange:extraPassive?.bonusRange,
            passiveActive:extraPassive?.active??(
              p.championId === 'malphite'
                ? hasMalphiteShield(p)
                : p.championId === 'vi'
                  ? hasViShield(p)
                  : false),
          },
          ccType: p.ccHardType ?? (p.charm?'charm':p.rootRemaining>0?'root':p.silenceRemaining>0?'silence':(p.blindRemaining??0)>0?'blind':p.slowRemaining > 0 ? 'slow' : p.asSlowRemaining > 0 ? 'as_slow' : null),
          ccRemaining: Number(
            (p.ccHardType?p.ccHardRemaining:p.charm?p.charm.remaining:p.rootRemaining>0?p.rootRemaining:p.silenceRemaining>0?p.silenceRemaining:(p.blindRemaining??0)>0?p.blindRemaining!:p.slowRemaining>0?p.slowRemaining:p.asSlowRemaining).toFixed(2)
          ),
          unstoppable: p.unstoppable,
          invisible: p.invisibleRemaining > 0,
          inBush: p.inBush,
          vayneRRemaining: Number(p.vayneRRemaining.toFixed(1)),
          vayneQEmpowered: p.vayneQEmpowered,
          malphiteWActive: p.malphiteWActiveTimer > 0,
          malphiteShieldActive: hasMalphiteShield(p),
          viPassiveShieldActive: hasViShield(p),
          viECharges: p.viECharges,
          viEEmpowered: p.viEEmpowered,
          viEAttack: p.championId==='vi'&&p.anim==='attack'&&p.animTimer>0&&p.aaEmpoweredSnapshot||undefined,
          syndraArtCast:p.championId==='syndra'&&p.alive&&(p.heroState.syndraArtUntil??0)>ctx.time?{skill:(['Q','W','E','R'] as const)[(p.heroState.syndraArtCode??1)-1],facing:p.heroState.syndraArtFacing??p.facing}:undefined,
          lucianQArtFacing:p.championId==='lucian'&&p.alive&&(p.heroState.lucianQArtUntil??0)>ctx.time?p.heroState.lucianQArtFacing:undefined,
          luxRArtFacing:p.championId==='lux'&&p.alive&&(p.heroState.luxRArtUntil??0)>ctx.time?p.heroState.luxRArtFacing:undefined,
          instantArtCast:instantArtCast(p,ctx.time),
          veigarArtCast:p.championId==='veigar'&&p.alive&&(p.heroState.veigarArtUntil??0)>ctx.time?{skill:(['Q','W','E','R'] as const)[(p.heroState.veigarArtCode??1)-1],facing:p.heroState.veigarArtFacing??p.facing}:undefined,
          blitzEAttack: p.championId==='blitzcrank'&&p.anim==='attack'&&p.animTimer>0&&p.aaEmpoweredSnapshot||undefined,
          viWAsBuff: Number(p.viWAsBuffTimer.toFixed(1)),
          armorShredded: Number(p.armorShredRemaining.toFixed(1)),
          slowed: Number(p.slowRemaining.toFixed(1)),
          asSlowed: Number(p.asSlowRemaining.toFixed(1)),
          hasted: Number(p.hasteRemaining.toFixed(1)),
          viQCharge: p.viQCharging
            ? {
                active: true,
                elapsed: Number(p.viQChargeElapsed.toFixed(2)),
                maxPowerTime: VI_Q.maxPowerTime,
                ratio: Number(Math.min(1, p.viQChargeElapsed / VI_Q.maxPowerTime).toFixed(2)),
                aimX: Math.round(p.viQAimX),
                aimY: Math.round(p.viQAimY),
              }
            : null,
          vayneWStacks: 0,
          viWStacks: 0,
          vayneWStacksBy: Object.fromEntries(p.vayneWStacksBy),
          viWStacksBy: Object.fromEntries(
            Array.from(p.viWStacksBy.entries()).map(([k, v]) => [k, v.count])
          ),
        };
        fullPlayers.set(p.id,full);
        const dto=remotePlayerSnapshot(full,p.trainingDummy?undefined:remoteSummonerSnapshot(p));
        remote={dto,json:JSON.stringify(dto)};
        remotePlayers.set(p.id,remote);
        }
        const marks=marked(p.id);
        const vw=p.vayneWStacksBy.get(viewer.id)??0;
        const viw=p.viWStacksBy.get(viewer.id)?.count??0;
        if(isSelf){
          visiblePlayersJson.push(JSON.stringify({...full,...marks,vayneWStacks:vw,viWStacks:viw}));
        }else if(!marks.heroMark&&!marks.braumStacks&&vw===0&&viw===0){
          visiblePlayersJson.push(remote!.json);
        }else{
          visiblePlayersJson.push(JSON.stringify({...remote!.dto,...marks,vayneWStacks:vw,viWStacks:viw}));
        }
      }

      const minionsJson=minionsSnap.map((m,i)=>{
        const live=ctx.minions.get(m.id);
        const marks=marked(m.id);
        const exec=!!live&&isMinionExecutable(viewer,live);
        if(!marks.heroMark&&!marks.braumStacks&&!exec)return minionBaseJson[i];
        return JSON.stringify({...m,...marks,...(exec?{lastHit:true}:{})});
      });

      const prediction={
        allowed:ctx.matchState==='playing'&&viewer.alive&&!viewer.dash&&!viewer.knockback&&!viewer.charm&&viewer.ccHardRemaining<=0&&viewer.rootRemaining<=0&&
          !castBlocksWalking(viewer)&&heroKitFor(viewer.championId)?.canMove?.(viewer)!==false&&
          heroKitFor(viewer.championId)?.canReceiveOrders?.(viewer)!==false,
        target:!viewer.attackTargetId&&!viewer.pendingCast&&viewer.moveTarget?{...viewer.moveTarget}:null,
      };
      const trainingPart=viewer.devTraining?`,"training":${JSON.stringify({...viewer.devTraining,dummies:joinedPlayers.filter(p=>p.trainingDummy?.ownerId===viewer.id).length})}`:'';
      const endsPart=visibleEnds.length?`,"projectileEnds":${JSON.stringify(visibleEnds)}`:'';
      const json=`{"type":"snapshot","inputAck":${ctx.inputs.ack(viewer.id)},"prediction":${JSON.stringify(prediction)}${trainingPart},"tick":${ctx.tick},"time":${Number(ctx.time.toFixed(1))},"matchState":${JSON.stringify(ctx.matchState)},"winner":${JSON.stringify(ctx.winner)},"blueKills":${ctx.blueKills},"redKills":${ctx.redKills},"rematchVotes":${ctx.rematchVotes.size},"playersNeeded":${playersNeeded},"players":[${visiblePlayersJson.join(',')}],"scoreboard":${scoreboardJson},"minions":[${minionsJson.join(',')}],"structures":${structuresJson},"projectiles":${projectilesJsonByTeam[viewerTeam]}${endsPart},"zones":${zonesJsonByTeam[viewerTeam]},"relics":${relicsJson},"effects":${effectsJsonByTeam[viewerTeam]}}`;
      if(sendRawPacket(viewer.ws,json,'snapshot'))markProjectileEndsSent(ctx,viewer.ws,unsentEnds);
    }
  }
