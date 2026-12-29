import {clearAsSlows,clearResistances,clearSlows} from './timedEffects.js';
import {normalizeSummoners,resetSummoners} from './summonerSpells.js';
import { WebSocket } from 'ws';
import {resetFollow} from './skillFollow.js';
import {
  CHAMPIONS,
  MALPHITE_P,
  VI_E,
  getChampionCatalog,resourceTypeOf
} from './champions.js';
import {
  computeStats
} from './combat.js';
import {
  BLUE_FOUNTAIN,
  MINION_FIRST_WAVE,
  RED_FOUNTAIN,
  RELIC_CONFIGS,
  RELIC_INITIAL_SPAWN,
  STRUCTURE_CONFIGS,
  THEME_COLORS,
  generateFallbackColor,
  getMapConfig,
  type ThemeColorDef
} from './constants.js';
import type {
  Team
} from './protocol.js';
import type {
  PlayerEntity
} from './types.js';

import {clearProjectileTimeline} from './projectileTimeline.js';
import { clearAbilityRuntime } from './heroRuntime.js';
import { resetHeroState } from './heroKits.js';
import type { GameRoom } from './gameRoom.js';

export function resetWorld(ctx: GameRoom): void {
    clearAbilityRuntime(ctx);clearProjectileTimeline(ctx);
    ctx.inputs.reset();
    for(const [id,p] of ctx.players)if(p.trainingDummy)ctx.players.delete(id);
    ctx.time = 0;
    ctx.tick = 0;
    ctx.minions.clear();
    ctx.projectiles = [];
    ctx.effects = [];
    ctx.blueKills = 0;
    ctx.redKills = 0;
    ctx.matchState = 'playing';
    ctx.winner = null;
    ctx.rematchVotes.clear();
    ctx.nextWaveTime = MINION_FIRST_WAVE;
    ctx.waveCount=0;

    ctx.structures.clear();
    for (const cfg of STRUCTURE_CONFIGS) {
      ctx.structures.set(cfg.id, {
        kind: 'structure',
        id: cfg.id,
        team: cfg.team,
        structureType: cfg.kind,
        protectedBy: [...cfg.protectedBy],
        contributors:new Set(),
        x: cfg.x,
        y: cfg.y,
        radius: cfg.radius,
        hp: cfg.hp,
        maxHp: cfg.hp,
        armor: cfg.armor,
        mr: cfg.mr,
        range: cfg.range,
        ad: cfg.ad,
        as: cfg.as,
        aaCooldown: 0,
        alive: true,
        targetId: null,
        rampStacks: 0,
        rampTargetId: null,
      });
    }

    ctx.relics = RELIC_CONFIGS.map((r) => ({
      id: r.id,
      x: r.x,
      y: r.y,
      available: false,
      respawnTimer: RELIC_INITIAL_SPAWN,
      healingActive: false,
      healTimer: 0,
      healTriggerTeam: null,
    }));

    // Reset joined players cleanly
    for (const p of ctx.players.values()) {
      if (!p.joined) continue;
      ctx.resetPlayerForMatch(p);
    }
  }

export function resetPlayerForMatch(ctx: GameRoom, p: PlayerEntity): void {
    const def = CHAMPIONS[p.championId];
    const spawn = p.team === 'blue' ? BLUE_FOUNTAIN : RED_FOUNTAIN;
    p.x = spawn.spawnX + (Math.random() - 0.5) * 60;
    p.y = spawn.spawnY + (Math.random() - 0.5) * 90;
    p.z = 0;
    p.radius = def.radius;
    p.facing = p.team === 'blue' ? 0 : Math.PI;
    p.anim = 'idle';
    p.animTimer = 0;
    p.castSkill = undefined;

    p.level = 3;
    p.xp = 0;
    p.skillPoints = 0;
    p.ranks = { Q: 1, W: 1, E: 1, R: 0 };
    p.cooldowns = { Q: 0, W: 0, E: 0, R: 0 };
    resetSummoners(p);
    p.kills = 0;p.multiKillCount=0;p.lastChampionKillTime=undefined;
    p.deaths = 0;
    p.assists = 0;
    p.turretKills=0;p.turretAssists=0;p.critProgress=0;
    p.cs = 0;p.cannonCs=0;
    p.damageDealt = 0;
    p.alive = true;
    p.respawnTimer = 0;

    p.moveTarget = null;
    p.attackTargetId = null;p.resumeAttackOnlyInRange=false;resetFollow(p);
    p.attackMoveTarget = null;
    p.pendingCast = null;
    p.aaCooldown = 0;
    p.aaWindup = 0;
    p.aaWindupTargetId = null;
    p.aaEmpoweredSnapshot = false;

    p.shields = [];
    p.ccHardType = null;
    p.ccHardRemaining = 0;
    p.ccHardTotal = 0;
    clearSlows(p);
    clearAsSlows(p);
    p.hastePct = 0;
    p.hasteRemaining = 0;
    p.armorShredRemaining = 0;
    p.unstoppable = false;
    p.invisibleRemaining = 0;
    p.inBush = false;
    p.bushRevealTimer = 0;
    p.lastDamagedTime = -99;
    p.dash = null;
    p.knockback = null;
    p.recentDamagers.clear();
    p.recentAssistants.clear();
    p.recentVictimsDamaged.clear();

    p.vayneQEmpowered = false;
    p.vayneQEmpowerTimer = 0;
    p.vayneQWaitingCd = false;
    p.vayneRRemaining = 0;
    p.vayneRMaxDuration = 0;
    p.vayneWCurrentTargetId = null;
    p.vayneWStacksOnTarget = 0;

    p.malphitePassiveTimer = 0;
    p.malphiteWActiveTimer = 0;
    p.malphiteWFirstHitReady = false;

    p.viPassiveCd = 0;
    p.viQCharging = false;
    p.viQChargeElapsed = 0;
    p.viQAimX = p.x;
    p.viQAimY = p.y;
    p.viECharges = VI_E.maxCharges;
    p.viERechargeTimer = 0;
    p.viECastDelay = 0;
    p.viEEmpowered = false;
    p.viEEmpowerTimer = 0;
    p.viWAsBuffTimer = 0;
    p.viWAsBuffPct = 0;

    p.vayneWStacksBy.clear();
    p.viWStacksBy.clear();

    p.rootRemaining=0;p.silenceRemaining=0;p.blindRemaining=0;p.charm=undefined;p.attackDamageReduction=undefined;clearResistances(p);p.heroMatchState={};resetHeroState(p);
    computeStats(p, ctx);
    p.hp = p.stats.maxHp;
    p.mp = resourceTypeOf(p.championId)==='rage'?0:p.stats.maxMp;

    // Malphite spawns with Granite Shield ready
    if (p.championId === 'malphite') {
      p.shields.push({
        source: 'malphite_p',
        amount: Math.round(p.stats.maxHp * MALPHITE_P.shieldMaxHpRatio),
        remaining: Infinity,
      });
      computeStats(p, ctx);
    }
  }

export function getUsedColorIds(ctx: GameRoom, excludePlayerId?: string): Set<string> {
    const used = new Set<string>();
    for (const p of ctx.players.values()) {
      if (p.id === excludePlayerId||p.trainingDummy) continue;
      used.add(p.themeColor.id);
    }
    return used;
  }

export function allocateColor(ctx: GameRoom, preferredId?: string, excludePlayerId?: string): ThemeColorDef {
    const used = ctx.getUsedColorIds(excludePlayerId);
    if (preferredId && !used.has(preferredId)) {
      const found = THEME_COLORS.find((c) => c.id === preferredId);
      if (found) return found;
    }
    for (const c of THEME_COLORS) {
      if (!used.has(c.id)) return c;
    }
    while (true) {
      const fb = generateFallbackColor(ctx.customColorIdx++);
      if (!used.has(fb.id)) return fb;
    }
  }

export function pickAutoTeam(ctx: GameRoom): Team {
    let blue = 0;
    let red = 0;
    for (const p of ctx.players.values()) {
      if (!p.joined||p.trainingDummy) continue;
      if (p.team === 'blue') blue++;
      else red++;
    }
    return blue <= red ? 'blue' : 'red';
  }

export function createPlayerEntity(id:string,ws:WebSocket,color:ThemeColorDef):PlayerEntity{
    return {
      kind: 'player',
      id,
      ws,
      joined: false,
      username: `玩家${id.slice(2)}`,
      championId: 'vayne',
      championName: CHAMPIONS.vayne.name,
      team: 'blue',
      themeColor: color,
      x: BLUE_FOUNTAIN.spawnX,
      y: BLUE_FOUNTAIN.spawnY,
      z: 0,
      radius: CHAMPIONS.vayne.radius,
      facing: 0,
      anim: 'idle',
      animTimer: 0,
      hp: CHAMPIONS.vayne.hp,
      mp: CHAMPIONS.vayne.mp,
      level: 3,
      xp: 0,
      skillPoints: 0,
      ranks: { Q: 1, W: 1, E: 1, R: 0 },
      cooldowns: { Q: 0, W: 0, E: 0, R: 0 },
      summoners:normalizeSummoners(undefined),summonerCooldowns:{D:0,F:0},summonerState:{},summonerTargets:{},
      kills: 0,multiKillCount:0,
      deaths: 0,
      assists: 0,
      turretKills:0,turretAssists:0,critProgress:0,
      cs: 0,cannonCs:0,
      damageDealt: 0,
      alive: false,
      respawnTimer: 0,
      moveTarget: null,
      attackTargetId: null,
      attackMoveTarget: null,
      pendingCast: null,
      aaCooldown: 0,
      aaWindup: 0,
      heroState:{},heroMatchState:{},heroMarks:new Map(),rootRemaining:0,silenceRemaining:0,
      aaWindupTargetId: null,
      aaEmpoweredSnapshot: false,
      shields: [],
      ccHardType: null,
      ccHardRemaining: 0,
      ccHardTotal: 0,
      slowPct: 0,
      slowRemaining: 0,
      asSlowPct: 0,
      asSlowRemaining: 0,
      hastePct: 0,
      hasteRemaining: 0,
      armorShredRemaining: 0,
      unstoppable: false,
      invisibleRemaining: 0,
      inBush: false,
      bushRevealTimer: 0,
      lastDamagedTime: -99,
      dash: null,
      knockback: null,
      recentDamagers: new Map(),
      recentAssistants:new Map(),
      recentVictimsDamaged: new Map(),
      vayneQEmpowered: false,
      vayneQEmpowerTimer: 0,
      vayneQWaitingCd: false,
      vayneRRemaining: 0,
      vayneRMaxDuration: 0,
      vayneWCurrentTargetId: null,
      vayneWStacksOnTarget: 0,
      malphitePassiveTimer: 0,
      malphiteWActiveTimer: 0,
      malphiteWFirstHitReady: false,
      viPassiveCd: 0,
      viQCharging: false,
      viQChargeElapsed: 0,
      viQAimX: 0,
      viQAimY: 0,
      viECharges: VI_E.maxCharges,
      viERechargeTimer: 0,
      viECastDelay: 0,
      viEEmpowered: false,
      viEEmpowerTimer: 0,
      viWAsBuffTimer: 0,
      viWAsBuffPct: 0,
      vayneWStacksBy: new Map(),
      viWStacksBy: new Map(),
      stats: {
        maxHp: CHAMPIONS.vayne.hp,
        maxMp: CHAMPIONS.vayne.mp,
        baseAd: CHAMPIONS.vayne.ad,
        bonusAd: 0,
        ad: CHAMPIONS.vayne.ad,
        armor: CHAMPIONS.vayne.armor,
        mr: CHAMPIONS.vayne.mr,
        as: CHAMPIONS.vayne.as,
        ms: CHAMPIONS.vayne.ms,
        range: CHAMPIONS.vayne.range,
        critChancePct:0,abilityHaste:0,skillAmpPct:0,
      },
    };
}
export function handleConnect(ctx:GameRoom,ws:WebSocket,devAllowed=false):string{
    const id=`p_${ctx.nextEntityId++}`,color=ctx.allocateColor();
    const player=createPlayerEntity(id,ws,color);
    if(ctx.devToolsEnabled&&devAllowed)player.devTraining={noCooldown:false,infiniteResource:false};
    ctx.players.set(id, player);

    sendBattleWelcome(ctx,player);
    ctx.broadcastLobby();
    return id;
  }

export function sendBattleWelcome(ctx:GameRoom,player:PlayerEntity):void{
  ctx.sendJson(player.ws,{
    type:'welcome',devToolsEnabled:!!player.devTraining,playerId:player.id,
    assignedColor:player.themeColor,availableColors:THEME_COLORS,
    lobbyPlayers:ctx.getLobbyPlayers(),usedColorIds:Array.from(ctx.getUsedColorIds()),
    mapConfig:getMapConfig(),champions:getChampionCatalog(),
  });
}
export function sendBattleJoined(ctx:GameRoom,player:PlayerEntity):void{
  ctx.sendJson(player.ws,{type:'joined',playerId:player.id,team:player.team,championId:player.championId,
    championName:player.championName,themeColor:player.themeColor,username:player.username});
}