import { WebSocket } from 'ws';
import {
  CHAMPIONS,
  getSkillGeometry,
  MALPHITE_P,
  VAYNE_Q,
  VI_E,
  VI_P,
  VI_Q,
  XP_TO_NEXT,
  canLevelUpSkill,
  type ChampionId,
} from './champions.js';
import {
  applyCC,
  applyDamage,
  applyHeal,
  applyVayneWStack,
  applyViWStack,
  computeStats,
  getStructureInvulnerable,
  getTotalShield,
  hasMalphiteShield,
  hasViShield,
} from './combat.js';
import {
  BLUE_FOUNTAIN,
  BUSHES,
  DT,
  MINION_FIRST_WAVE,
  MINION_WAVE_INTERVAL,
  RED_FOUNTAIN,
  RELIC_CONFIGS,
  RELIC_HEAL_DELAY,
  RELIC_HEAL_RADIUS,
  RELIC_INITIAL_SPAWN,
  RELIC_RESPAWN,
  STRUCTURE_CONFIGS,
  THEME_COLORS,
  TICK_RATE,
  generateFallbackColor,
  getMapConfig,
  type ThemeColorDef,
} from './constants.js';
import type {
  ClientMessage,
  KillFeedEvent,
  LobbyPlayerDTO,
  SnapshotMessage,
  SnapshotPlayer,
  SnapshotSkillState,
  Team,
  VfxEvent,
} from './protocol.js';
import {
  clampToBridge,
  executeCast,
  getSkillManaCost,
  getSkillMaxCd,
  releaseViQ,
  startKnockback,
  triggerMalphiteWCone,
  triggerViEShockwave,
  updatePlayerDash,
  updateUnitKnockback,
  targetedCastRange,
  walkToward,
} from './skills.js';
import type {
  CombatUnit,
  GameRoomContext,
  MinionEntity,
  PlayerEntity,
  ProjectileEntity,
  RelicEntity,
  StructureEntity,
} from './types.js';

export class GameRoom implements GameRoomContext {
  time = 0;
  tick = 0;
  players = new Map<string, PlayerEntity>();
  minions = new Map<string, MinionEntity>();
  structures = new Map<string, StructureEntity>();
  projectiles: ProjectileEntity[] = [];
  relics: RelicEntity[] = [];
  effects: VfxEvent[] = [];
  nextEffectId = 1;
  nextEntityId = 1;
  blueKills = 0;
  redKills = 0;
  matchState: 'playing' | 'ended' = 'playing';
  winner: Team | null = null;
  rematchVotes = new Set<string>();

  private nextWaveTime = MINION_FIRST_WAVE;
  private customColorIdx = 1;
  private loopTimer: NodeJS.Timeout | null = null;

  constructor() {
    this.resetWorld();
  }

  start(): void {
    if (this.loopTimer) return;
    this.loopTimer = setInterval(() => this.step(DT), Math.round(1000 / TICK_RATE));
  }

  stop(): void {
    if (this.loopTimer) {
      clearInterval(this.loopTimer);
      this.loopTimer = null;
    }
  }

  private resetWorld(): void {
    this.time = 0;
    this.tick = 0;
    this.minions.clear();
    this.projectiles = [];
    this.effects = [];
    this.blueKills = 0;
    this.redKills = 0;
    this.matchState = 'playing';
    this.winner = null;
    this.rematchVotes.clear();
    this.nextWaveTime = MINION_FIRST_WAVE;

    this.structures.clear();
    for (const cfg of STRUCTURE_CONFIGS) {
      this.structures.set(cfg.id, {
        kind: 'structure',
        id: cfg.id,
        team: cfg.team,
        structureType: cfg.kind,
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
        lastAggroSwap: -10,
      });
    }

    this.relics = RELIC_CONFIGS.map((r) => ({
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
    for (const p of this.players.values()) {
      if (!p.joined) continue;
      this.resetPlayerForMatch(p);
    }
  }

  private resetPlayerForMatch(p: PlayerEntity): void {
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
    p.kills = 0;
    p.deaths = 0;
    p.assists = 0;
    p.cs = 0;
    p.damageDealt = 0;
    p.alive = true;
    p.respawnTimer = 0;

    p.moveTarget = null;
    p.attackTargetId = null;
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
    p.slowPct = 0;
    p.slowRemaining = 0;
    p.asSlowPct = 0;
    p.asSlowRemaining = 0;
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

    computeStats(p, this);
    p.hp = p.stats.maxHp;
    p.mp = p.stats.maxMp;

    // Malphite spawns with Granite Shield ready
    if (p.championId === 'malphite') {
      p.shields.push({
        source: 'malphite_p',
        amount: Math.round(p.stats.maxHp * MALPHITE_P.shieldMaxHpRatio),
        remaining: Infinity,
      });
      computeStats(p, this);
    }
  }

  private getUsedColorIds(excludePlayerId?: string): Set<string> {
    const used = new Set<string>();
    for (const p of this.players.values()) {
      if (p.id === excludePlayerId) continue;
      used.add(p.themeColor.id);
    }
    return used;
  }

  private allocateColor(preferredId?: string, excludePlayerId?: string): ThemeColorDef {
    const used = this.getUsedColorIds(excludePlayerId);
    if (preferredId && !used.has(preferredId)) {
      const found = THEME_COLORS.find((c) => c.id === preferredId);
      if (found) return found;
    }
    for (const c of THEME_COLORS) {
      if (!used.has(c.id)) return c;
    }
    while (true) {
      const fb = generateFallbackColor(this.customColorIdx++);
      if (!used.has(fb.id)) return fb;
    }
  }

  private pickAutoTeam(): Team {
    let blue = 0;
    let red = 0;
    for (const p of this.players.values()) {
      if (!p.joined) continue;
      if (p.team === 'blue') blue++;
      else red++;
    }
    return blue <= red ? 'blue' : 'red';
  }

  handleConnect(ws: WebSocket): string {
    const id = `p_${this.nextEntityId++}`;
    const color = this.allocateColor();
    const player: PlayerEntity = {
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
      hp: 550,
      mp: 232,
      level: 3,
      xp: 0,
      skillPoints: 0,
      ranks: { Q: 1, W: 1, E: 1, R: 0 },
      cooldowns: { Q: 0, W: 0, E: 0, R: 0 },
      kills: 0,
      deaths: 0,
      assists: 0,
      cs: 0,
      damageDealt: 0,
      alive: false,
      respawnTimer: 0,
      moveTarget: null,
      attackTargetId: null,
      attackMoveTarget: null,
      pendingCast: null,
      aaCooldown: 0,
      aaWindup: 0,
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
        maxHp: 550,
        maxMp: 232,
        baseAd: 60,
        bonusAd: 0,
        ad: 60,
        armor: 23,
        mr: 30,
        as: 0.658,
        ms: 330,
        range: 550,
      },
    };
    this.players.set(id, player);

    this.sendJson(ws, {
      type: 'welcome',
      playerId: id,
      assignedColor: color,
      availableColors: THEME_COLORS,
      lobbyPlayers: this.getLobbyPlayers(),
      usedColorIds: Array.from(this.getUsedColorIds()),
      mapConfig: getMapConfig(),
    });
    this.broadcastLobby();
    return id;
  }

  handleDisconnect(playerId: string): void {
    this.players.delete(playerId);
    this.rematchVotes.delete(playerId);
    this.broadcastLobby();
  }

  handleMessage(playerId: string, raw: string): void {
    const p = this.players.get(playerId);
    if (!p) return;
    let msg: ClientMessage;
    try {
      msg = JSON.parse(raw) as ClientMessage;
    } catch {
      return;
    }

    if (msg.type === 'ping') {
      this.sendJson(p.ws, { type: 'pong', t: msg.t });
      return;
    }

    if (msg.type === 'change_color') {
      const used = this.getUsedColorIds(p.id);
      if (!used.has(msg.colorId)) {
        const found = THEME_COLORS.find((c) => c.id === msg.colorId);
        if (found) {
          p.themeColor = found;
          this.broadcastLobby();
        }
      }
      return;
    }

    if (msg.type === 'join') {
      const safeName = String(msg.username ?? '').trim().slice(0, 14) || `召唤师${p.id.slice(2)}`;
      const champId: ChampionId =
        msg.championId === 'vayne' || msg.championId === 'malphite' || msg.championId === 'vi'
          ? msg.championId
          : 'vayne';
      p.username = safeName;
      p.championId = champId;
      p.championName = CHAMPIONS[champId].name;
      p.team = msg.team === 'blue' || msg.team === 'red' ? msg.team : this.pickAutoTeam();
      p.themeColor = this.allocateColor(msg.preferredColorId ?? p.themeColor.id, p.id);
      const firstJoin = !Array.from(this.players.values()).some(other => other.id !== p.id && other.joined);
      p.joined = true;

      if (firstJoin || this.matchState === 'ended') {
        this.resetWorld();
      } else {
        this.resetPlayerForMatch(p);
      }

      this.sendJson(p.ws, {
        type: 'joined',
        playerId: p.id,
        team: p.team,
        championId: p.championId,
        championName: p.championName,
        themeColor: p.themeColor,
        username: p.username,
      });
      this.broadcastLobby();
      return;
    }

    if (msg.type === 'rematch') {
      if (this.matchState === 'ended' && p.joined) {
        this.rematchVotes.add(p.id);
        const joinedCount = Array.from(this.players.values()).filter((x) => x.joined).length;
        // Start immediately when >= 1/2 or solo player votes
        if (this.rematchVotes.size >= Math.max(1, Math.ceil(joinedCount / 2))) {
          this.resetWorld();
        }
      }
      return;
    }

    if (!p.joined || this.matchState === 'ended') return;

    if (msg.type === 'level_up') {
      if (['Q', 'W', 'E', 'R'].includes(msg.skill) && canLevelUpSkill(p.level, p.ranks, p.skillPoints, msg.skill)) {
        p.ranks[msg.skill] += 1;
        p.skillPoints -= 1;
        if (p.championId === 'vi' && msg.skill === 'E' && p.ranks.E === 1) {
          p.viECharges = VI_E.maxCharges;
        }
        computeStats(p, this);
        this.emitEffect({
          kind: 'text',
          x: p.x,
          y: p.y - 54,
          text: `${msg.skill} Lv.${p.ranks[msg.skill]}`,
          color: '#fde047',
        });
      }
      return;
    }

    // Skill points remain spendable while waiting to respawn.
    if (!p.alive) return;

    if (msg.type === 'move') {
      if (!Number.isFinite(msg.x) || !Number.isFinite(msg.y)) return;
      p.moveTarget = clampToBridge(this, msg.x, msg.y, p.radius);
      p.attackTargetId = null;
      p.attackMoveTarget = null;
      p.pendingCast = null;
      p.aaWindup = 0;
      p.aaWindupTargetId = null;
      return;
    }

    if (msg.type === 'attack') {
      const target = this.getUnit(msg.targetId);
      if (!target || target.team === p.team || !target.alive) return;
      if (target.kind === 'player' && !this.isEnemyVisibleToTeam(target, p.team)) return;
      p.attackTargetId = target.id;
      p.attackMoveTarget = null;
      p.moveTarget = null;
      p.pendingCast = null;
      return;
    }

    if (msg.type === 'attack_move') {
      if (!Number.isFinite(msg.x) || !Number.isFinite(msg.y)) return;
      p.attackMoveTarget = clampToBridge(this, msg.x, msg.y, p.radius);
      p.moveTarget = clampToBridge(this, msg.x, msg.y, p.radius);
      p.attackTargetId = null;
      p.pendingCast = null;
      return;
    }

    if (msg.type === 'stop') {
      p.moveTarget = null;
      p.attackTargetId = null;
      p.attackMoveTarget = null;
      p.pendingCast = null;
      p.aaWindup = 0;
      p.aaWindupTargetId = null;
      return;
    }

    if (msg.type === 'cast') {
      executeCast(this, p, msg.skill, msg.targetX, msg.targetY, msg.targetId);
      return;
    }

    if (msg.type === 'cast_start') {
      if (msg.skill === 'Q' && p.championId === 'vi') {
        executeCast(this, p, 'Q', msg.targetX, msg.targetY);
      }
      return;
    }

    if (msg.type === 'cast_aim') {
      if (p.viQCharging && Number.isFinite(msg.targetX) && Number.isFinite(msg.targetY)) {
        p.viQAimX = msg.targetX;
        p.viQAimY = msg.targetY;
        p.facing = Math.atan2(msg.targetY - p.y, msg.targetX - p.x);
      }
      return;
    }

    if (msg.type === 'cast_release') {
      if (msg.skill === 'Q' && p.championId === 'vi' && p.viQCharging) {
        releaseViQ(this, p, msg.targetX, msg.targetY);
      }
      return;
    }


  }

  private getLobbyPlayers(): LobbyPlayerDTO[] {
    const out: LobbyPlayerDTO[] = [];
    for (const p of this.players.values()) {
      out.push({
        id: p.id,
        username: p.username,
        championId: p.championId,
        championName: p.championName,
        team: p.team,
        themeColor: p.themeColor,
        joined: p.joined,
      });
    }
    return out;
  }

  private broadcastLobby(): void {
    const msg = {
      type: 'lobby_update',
      players: this.getLobbyPlayers(),
      usedColorIds: Array.from(this.getUsedColorIds()),
    };
    const str = JSON.stringify(msg);
    for (const p of this.players.values()) {
      if (p.ws.readyState === WebSocket.OPEN) {
        p.ws.send(str);
      }
    }
  }

  emitEffect(event: Omit<VfxEvent, 'id'>): void {
    this.effects.push({ ...event, id: this.nextEffectId++ });
  }

  getUnit(id: string): CombatUnit | null {
    return this.players.get(id) ?? this.minions.get(id) ?? this.structures.get(id) ?? null;
  }

  getTeamUnits(team: Team): CombatUnit[] {
    const list: CombatUnit[] = [];
    for (const p of this.players.values()) {
      if (p.joined && p.team === team && p.alive) list.push(p);
    }
    for (const m of this.minions.values()) {
      if (m.team === team && m.alive) list.push(m);
    }
    for (const s of this.structures.values()) {
      if (s.team === team && s.alive) list.push(s);
    }
    return list;
  }

  isEnemyVisibleToTeam(target: PlayerEntity, viewerTeam: Team): boolean {
    if (target.team === viewerTeam) return true;
    if (!target.alive) return false;
    if (target.invisibleRemaining > 0) return false; // Vayne R+Q invisibility
    if (!target.inBush || target.bushRevealTimer > 0) return true;

    // Check if any alive allied champion is in the same bush OR an allied turret reveals them
    const bush = BUSHES.find(
      (b) => target.x >= b.x && target.x <= b.x + b.w && target.y >= b.y && target.y <= b.y + b.h
    );
    if (!bush) return true;
    for (const ally of this.players.values()) {
      if (!ally.joined || !ally.alive || ally.team !== viewerTeam) continue;
      if (ally.x >= bush.x && ally.x <= bush.x + bush.w && ally.y >= bush.y && ally.y <= bush.y + bush.h) {
        return true;
      }
    }
    return false;
  }

  switchTurretAggro(attacker: PlayerEntity, victim: PlayerEntity): void {
    for (const s of this.structures.values()) {
      if (!s.alive || s.structureType !== 'turret' || s.team !== victim.team) continue;
      if (
        Math.hypot(attacker.x - s.x, attacker.y - s.y) <= s.range + attacker.radius &&
        Math.hypot(victim.x - s.x, victim.y - s.y) <= s.range + victim.radius + 80
      ) {
        if (s.targetId !== attacker.id && this.time - s.lastAggroSwap > 0.3) {
          s.targetId = attacker.id;
          s.lastAggroSwap = this.time;
        }
      }
    }
  }

  grantXp(team: Team, x: number, y: number, amount: number, killerId?: string): void {
    const eligible: PlayerEntity[] = [];
    for (const p of this.players.values()) {
      if (!p.joined || !p.alive || p.team !== team) continue;
      if (p.id === killerId || Math.hypot(p.x - x, p.y - y) <= 1050) {
        eligible.push(p);
      }
    }
    if (eligible.length === 0) return;
    const share = amount / Math.max(1, eligible.length * 0.8);
    for (const p of eligible) {
      this.addPlayerXp(p, share);
    }
  }

  private addPlayerXp(p: PlayerEntity, amount: number): void {
    if (p.level >= 18) return;
    p.xp += amount;
    let req = XP_TO_NEXT[p.level] ?? 0;
    while (p.level < 18 && req > 0 && p.xp >= req) {
      p.xp -= req;
      p.level += 1;
      p.skillPoints += 1;
      const oldMaxHp = p.stats.maxHp;
      const oldMaxMp = p.stats.maxMp;
      computeStats(p, this);
      p.hp = Math.min(p.stats.maxHp, p.hp + (p.stats.maxHp - oldMaxHp));
      p.mp = Math.min(p.stats.maxMp, p.mp + (p.stats.maxMp - oldMaxMp));
      this.emitEffect({
        kind: 'level_up',
        x: p.x,
        y: p.y,
        radius: 56,
        color: '#fde047',
      });
      this.emitEffect({
        kind: 'text',
        x: p.x,
        y: p.y - 56,
        text: `升级 Lv.${p.level}!`,
        color: '#fef08a',
      });
      req = XP_TO_NEXT[p.level] ?? 0;
    }
  }

  broadcastKillFeed(killer: CombatUnit | null, victim: PlayerEntity): void {
    let killerName = '防御塔/小兵';
    let killerChamp = '';
    let killerColor = '#94a3b8';
    let killerTeam: Team | null = null;
    if (killer && killer.kind === 'player') {
      killerName = killer.username;
      killerChamp = killer.championName;
      killerColor = killer.themeColor.hex;
      killerTeam = killer.team;
    } else if (killer && killer.kind === 'structure') {
      killerName = killer.team === 'blue' ? '蓝方防御塔' : '红方防御塔';
      killerTeam = killer.team;
    } else if (killer && killer.kind === 'minion') {
      killerName = killer.team === 'blue' ? '蓝方小兵' : '红方小兵';
      killerTeam = killer.team;
    }

    const evt: KillFeedEvent = {
      type: 'kill_feed',
      killerName,
      killerChamp,
      killerColor,
      killerTeam,
      victimName: victim.username,
      victimChamp: victim.championName,
      victimColor: victim.themeColor.hex,
      victimTeam: victim.team,
      time: this.time,
    };
    const str = JSON.stringify(evt);
    for (const p of this.players.values()) {
      if (p.ws.readyState === WebSocket.OPEN) p.ws.send(str);
    }
  }

  private sendJson(ws: WebSocket, obj: unknown): void {
    if (ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify(obj));
    }
  }

  step(dt: number): void {
    this.tick += 1;
    if (this.matchState === 'playing') {
      this.time += dt;

      // Spawn minion waves
      if (this.time >= this.nextWaveTime) {
        this.spawnMinionWave();
        this.nextWaveTime += MINION_WAVE_INTERVAL;
      }

      // Update health relics
      this.updateRelics(dt);

      // Update players
      for (const p of this.players.values()) {
        if (!p.joined) continue;
        this.updatePlayer(p, dt);
      }

      // Update minions
      this.updateMinions(dt);

      // Update structures (turrets)
      this.updateStructures(dt);

      // Update projectiles
      this.updateProjectiles(dt);
    }

    // Broadcast snapshots every tick (30Hz)
    this.broadcastSnapshots();
    this.effects = [];
  }

  private spawnMinionWave(): void {
    const waveConfigs: { kind: 'melee' | 'caster'; ox: number; oy: number }[] = [
      { kind: 'melee', ox: 0, oy: -48 },
      { kind: 'melee', ox: 0, oy: 48 },
      { kind: 'caster', ox: -72, oy: -42 },
      { kind: 'caster', ox: -72, oy: 42 },
    ];
    for (const team of ['blue', 'red'] as Team[]) {
      const baseX = team === 'blue' ? 600 : 2800;
      const dir = team === 'blue' ? 1 : -1;
      for (const wc of waveConfigs) {
        const isMelee = wc.kind === 'melee';
        const id = `m_${this.nextEntityId++}`;
        const m: MinionEntity = {
          kind: 'minion',
          id,
          team,
          minionType: wc.kind,
          x: baseX + wc.ox * dir,
          y: BLUE_FOUNTAIN.spawnY + wc.oy,
          z: 0,
          radius: isMelee ? 16 : 14,
          facing: team === 'blue' ? 0 : Math.PI,
          hp: isMelee ? 480 : 300,
          maxHp: isMelee ? 480 : 300,
          ad: isMelee ? 18 : 26,
          armor: isMelee ? 12 : 4,
          mr: 0,
          range: isMelee ? 68 : 280,
          as: isMelee ? 1.1 : 0.72,
          ms: 175,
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
        this.minions.set(id, m);
      }
    }
  }

  private updateRelics(dt: number): void {
    for (const r of this.relics) {
      if (r.healingActive) {
        r.healTimer -= dt;
        if (r.healTimer <= 0) {
          r.healingActive = false;
          r.healTimer = 0;
          r.respawnTimer = RELIC_RESPAWN;
          // Heal all alive champions within radius
          for (const p of this.players.values()) {
            if (!p.joined || !p.alive) continue;
            if (Math.hypot(p.x - r.x, p.y - r.y) <= RELIC_HEAL_RADIUS) {
              const missing = Math.max(0, p.stats.maxHp - p.hp);
              const healAmt = p.stats.maxHp * 0.12 + missing * 0.14;
              applyHeal(this, p, healAmt);
              p.mp = Math.min(p.stats.maxMp, p.mp + p.stats.maxMp * 0.16);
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
      for (const p of this.players.values()) {
        if (!p.joined || !p.alive) continue;
        if (Math.hypot(p.x - r.x, p.y - r.y) <= 52) {
          r.available = false;
          r.healingActive = true;
          r.healTimer = RELIC_HEAL_DELAY;
          r.healTriggerTeam = p.team;
          // Immediate small pickup heal for triggerer
          applyHeal(this, p, p.stats.maxHp * 0.08);
          p.mp = Math.min(p.stats.maxMp, p.mp + p.stats.maxMp * 0.1);
          break;
        }
      }
    }
  }

  private updatePlayer(p: PlayerEntity, dt: number): void {
    // Respawn handling
    if (!p.alive) {
      p.respawnTimer -= dt;
      if (p.respawnTimer <= 0) {
        const spawn = p.team === 'blue' ? BLUE_FOUNTAIN : RED_FOUNTAIN;
        p.alive = true;
        p.x = spawn.spawnX + (Math.random() - 0.5) * 50;
        p.y = spawn.spawnY + (Math.random() - 0.5) * 70;
        p.z = 0;
        p.anim = 'idle';
        computeStats(p, this);
        p.hp = p.stats.maxHp;
        p.mp = p.stats.maxMp;
        p.shields = [];
        p.ccHardType = null;
        p.ccHardRemaining = 0;
        p.slowRemaining = 0;
        p.asSlowRemaining = 0;
        p.hasteRemaining = 0;
        p.armorShredRemaining = 0;
        p.unstoppable = false;
        p.invisibleRemaining = 0;
        if (p.championId === 'malphite') {
          p.shields.push({
            source: 'malphite_p',
            amount: Math.round(p.stats.maxHp * MALPHITE_P.shieldMaxHpRatio),
            remaining: Infinity,
          });
          p.malphitePassiveTimer = 0;
        }
      }
      return;
    }

    // Passive ARAM XP & regen
    this.addPlayerXp(p, 5.5 * dt);
    const def = CHAMPIONS[p.championId];
    const lvScale = p.level - 1;
    p.hp = Math.min(p.stats.maxHp, p.hp + ((def.hpRegen + def.hpRegenPerLv * lvScale) / 5) * dt);
    p.mp = Math.min(p.stats.maxMp, p.mp + ((def.mpRegen + def.mpRegenPerLv * lvScale) / 5 + 3.0) * dt);

    // Fountain fast heal
    const f = p.team === 'blue' ? BLUE_FOUNTAIN : RED_FOUNTAIN;
    if (p.x >= f.x1 && p.x <= f.x2 && p.y >= f.y1 && p.y <= f.y2) {
      p.hp = Math.min(p.stats.maxHp, p.hp + 180 * dt);
      p.mp = Math.min(p.stats.maxMp, p.mp + 160 * dt);
    }

    // Cooldowns & timers
    if (p.cooldowns.Q > 0) p.cooldowns.Q = Math.max(0, p.cooldowns.Q - dt);
    if (p.cooldowns.W > 0) p.cooldowns.W = Math.max(0, p.cooldowns.W - dt);
    if (p.cooldowns.E > 0) p.cooldowns.E = Math.max(0, p.cooldowns.E - dt);
    if (p.cooldowns.R > 0) p.cooldowns.R = Math.max(0, p.cooldowns.R - dt);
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
    if (p.slowRemaining > 0) {
      p.slowRemaining = Math.max(0, p.slowRemaining - dt);
      if (p.slowRemaining <= 0) p.slowPct = 0;
    }
    if (p.asSlowRemaining > 0) {
      p.asSlowRemaining = Math.max(0, p.asSlowRemaining - dt);
      if (p.asSlowRemaining <= 0) p.asSlowPct = 0;
    }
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

    // Decay Vi W stacks on this player (4s)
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
      if (!hasMalphiteShield(p)) {
        p.malphitePassiveTimer -= dt;
        if (p.malphitePassiveTimer <= 0) {
          p.shields.push({
            source: 'malphite_p',
            amount: Math.round(p.stats.maxHp * MALPHITE_P.shieldMaxHpRatio),
            remaining: Infinity,
          });
          p.malphitePassiveTimer = 0;
        }
      }
    } else if (p.championId === 'vi') {
      if (p.viPassiveCd > 0) p.viPassiveCd = Math.max(0, p.viPassiveCd - dt);
      if (p.viWAsBuffTimer > 0) {
        p.viWAsBuffTimer = Math.max(0, p.viWAsBuffTimer - dt);
        if (p.viWAsBuffTimer <= 0) p.viWAsBuffPct = 0;
      }
      if (p.viECastDelay > 0) p.viECastDelay = Math.max(0, p.viECastDelay - dt);
      if (p.viECharges < VI_E.maxCharges && p.ranks.E > 0) {
        p.viERechargeTimer -= dt;
        if (p.viERechargeTimer <= 0) {
          p.viECharges += 1;
          p.viERechargeTimer = p.viECharges < VI_E.maxCharges ? VI_E.rechargeCd[p.ranks.E - 1] : 0;
        }
      }
      if (p.viEEmpowered) {
        p.viEEmpowerTimer -= dt;
        if (p.viEEmpowerTimer <= 0) p.viEEmpowered = false;
      }
      if (p.viQCharging) {
        p.viQChargeElapsed += dt;
        if (p.viQChargeElapsed >= VI_Q.maxChargeTime) {
          // Charge expired: refund 50% mana & 3s CD (1:1 LOL rule)
          p.viQCharging = false;
          p.viQChargeElapsed = 0;
          const qMana = VI_Q.mana[Math.max(0, p.ranks.Q - 1)];
          p.mp = Math.min(p.stats.maxMp, p.mp + qMana * 0.5);
          p.cooldowns.Q = 3.0;
        }
      }
    }

    // Recompute stats dynamically before movement/combat
    computeStats(p, this);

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
      updateUnitKnockback(this, p, dt);
      return;
    }

    // Active dash (Q/R)
    if (p.dash) {
      updatePlayerDash(this, p, dt);
      return;
    }

    // Cannot act while hard CC'd
    if (p.ccHardRemaining > 0) {
      p.anim = 'idle';
      return;
    }

    if (p.anim === 'cast' && p.animTimer > 0) return;

    // Handle pending point-and-click cast walking into range
    if (p.pendingCast) {
      const tgt = this.getUnit(p.pendingCast.targetId);
      if (!tgt || !tgt.alive || (tgt.kind === 'player' && !this.isEnemyVisibleToTeam(tgt, p.team))) {
        p.pendingCast = null;
        p.moveTarget = null;
      } else {
        p.moveTarget = { x: tgt.x, y: tgt.y };
        const castRange = targetedCastRange(p, p.pendingCast.skill);
        if (Math.hypot(tgt.x - p.x, tgt.y - p.y) <= castRange + tgt.radius) {
          const pc = p.pendingCast;
          p.pendingCast = null;
          p.moveTarget = null;
          executeCast(this, p, pc.skill, tgt.x, tgt.y, tgt.id, true);
          return;
        }
      }
    }

    // Attack-move target acquisition
    if (p.attackMoveTarget && !p.attackTargetId) {
      const enemy = this.findAutoTargetForPlayer(p, p.stats.range + 160);
      if (enemy) {
        p.attackTargetId = enemy.id;
      }
    }

    // Attack windup completion
    if (p.aaWindup > 0) {
      p.aaWindup -= dt;
      if (p.aaWindup <= 0) {
        const tgt = p.aaWindupTargetId ? this.getUnit(p.aaWindupTargetId) : null;
        p.aaWindupTargetId = null;
        if (tgt && tgt.alive && (tgt.kind !== 'player' || this.isEnemyVisibleToTeam(tgt, p.team)) && Math.hypot(tgt.x - p.x, tgt.y - p.y) <= p.stats.range + tgt.radius + (tgt.kind === 'structure' ? 0 : 25)) {
          this.firePlayerAutoAttack(p, tgt, p.aaEmpoweredSnapshot);
        }
      }
      p.anim = 'attack';
      return;
    }

    // Follow & attack target
    if (p.attackTargetId && !p.viQCharging) {
      const tgt = this.getUnit(p.attackTargetId);
      if (
        !tgt ||
        !tgt.alive ||
        tgt.team === p.team ||
        (tgt.kind === 'player' && !this.isEnemyVisibleToTeam(tgt, p.team))
      ) {
        p.attackTargetId = null;
        if (p.attackMoveTarget) {
          p.moveTarget = { ...p.attackMoveTarget };
        }
      } else {
        const dist = Math.hypot(tgt.x - p.x, tgt.y - p.y);
        const effRange = p.stats.range + tgt.radius;
        if (dist <= effRange) {
          p.moveTarget = null;
          p.facing = Math.atan2(tgt.y - p.y, tgt.x - p.x);
          if (p.aaCooldown <= 0) {
            // Start quick responsive AA windup
            p.aaWindup = Math.min(0.14, 0.22 / p.stats.as);
            p.aaWindupTargetId = tgt.id;
            p.aaEmpoweredSnapshot = p.vayneQEmpowered || p.viEEmpowered || p.malphiteWActiveTimer > 0;
            p.aaCooldown = 1 / p.stats.as;
            p.anim = 'attack';
            p.animTimer = 0.22;
          } else {
            p.anim = p.animTimer > 0 ? 'attack' : 'idle';
          }
          return;
        } else {
          p.moveTarget = { x: tgt.x, y: tgt.y };
        }
      }
    }

    // Move toward moveTarget
    if (p.moveTarget) {
      const dx = p.moveTarget.x - p.x;
      const dy = p.moveTarget.y - p.y;
      const dist = Math.hypot(dx, dy);
      if (dist <= 6) {
        p.moveTarget = null;
        p.attackMoveTarget = null;
        p.anim = p.animTimer > 0 ? p.anim : 'idle';
      } else {
        const step = Math.min(p.stats.ms * dt, dist);
        const clamped = walkToward(this,p.x,p.y,p.moveTarget.x,p.moveTarget.y,p.radius,step);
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

  private firePlayerAutoAttack(p: PlayerEntity, target: CombatUnit, _snapshotFlag: boolean): void {
    // Breaking stealth / bush reveal on AA
    p.invisibleRemaining = 0;
    p.bushRevealTimer = 1.5;

    if (p.championId === 'vayne') {
      const empowered = p.vayneQEmpowered;
      let dmg = p.stats.ad;
      if (empowered && p.ranks.Q > 0) {
        const bonusRatio = [0.75, 0.85, 0.95, 1.05, 1.15][p.ranks.Q - 1];
        dmg += p.stats.ad * bonusRatio;
        p.vayneQEmpowered = false;
        p.vayneQWaitingCd = false;
        // Start Q cooldown NOW after empowered AA fires! (1:1 LOL rule)
        p.cooldowns.Q = getSkillMaxCd(p, 'Q');
      }
      this.projectiles.push({
        id: `proj_${this.nextEntityId++}`,
        kind: 'vayne_aa',
        team: p.team,
        ownerId: p.id,
        ownerColor: empowered ? p.themeColor.light : p.themeColor.hex,
        targetId: target.id,
        x: p.x,
        y: p.y,
        vx: 0,
        vy: 0,
        speed: 1900,
        radius: empowered ? 9 : 6,
        damage: dmg,
        dmgType: 'physical',
        sourceTag: 'aa',
        empowered,
        applyVayneW: true,
      });
      return;
    }

    if (p.championId === 'malphite') {
      applyDamage(this, p, target, p.stats.ad, 'physical', 'aa');
      if (p.malphiteWActiveTimer > 0 && p.ranks.W > 0) {
        const firstHit = p.malphiteWFirstHitReady;
        p.malphiteWFirstHitReady = false;
        triggerMalphiteWCone(this, p, target, firstHit);
      }
      return;
    }

    // Vi melee AA
    applyDamage(this, p, target, p.stats.ad, 'physical', 'aa');
    if (p.viEEmpowered && p.ranks.E > 0) {
      p.viEEmpowered = false;
      triggerViEShockwave(this, p, target);
    } else {
      applyViWStack(this, p, target);
    }
  }

  private findAutoTargetForPlayer(p: PlayerEntity, range: number): CombatUnit | null {
    const enemyTeam = p.team === 'blue' ? 'red' : 'blue';
    let best: CombatUnit | null = null;
    let bestScore = Infinity;
    for (const u of this.getTeamUnits(enemyTeam)) {
      if (!u.alive) continue;
      if (u.kind === 'player' && !this.isEnemyVisibleToTeam(u, p.team)) continue;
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

  private updateMinions(dt: number): void {
    for (const m of this.minions.values()) {
      if (!m.alive) continue;
      if (m.aaCooldown > 0) m.aaCooldown = Math.max(0, m.aaCooldown - dt);
      if (m.slowRemaining > 0) {
        m.slowRemaining = Math.max(0, m.slowRemaining - dt);
        if (m.slowRemaining <= 0) m.slowPct = 0;
      }
      if (m.asSlowRemaining > 0) {
        m.asSlowRemaining = Math.max(0, m.asSlowRemaining - dt);
        if (m.asSlowRemaining <= 0) m.asSlowPct = 0;
      }
      if (m.armorShredRemaining > 0) m.armorShredRemaining = Math.max(0, m.armorShredRemaining - dt);
      for (const [k, v] of m.viWStacksBy.entries()) {
        v.timer -= dt;
        if (v.timer <= 0) m.viWStacksBy.delete(k);
      }

      if (m.knockback) {
        updateUnitKnockback(this, m, dt);
        continue;
      }
      if (m.ccHardRemaining > 0) {
        m.ccHardRemaining = Math.max(0, m.ccHardRemaining - dt);
        if (m.ccHardRemaining <= 0) m.ccHardType = null;
        m.z = m.ccHardType === 'knockup' ? Math.sin(m.ccHardRemaining * 5) * 16 + 8 : 0;
        continue;
      }
      m.z = 0;

      const enemyTeam = m.team === 'blue' ? 'red' : 'blue';
      let target: CombatUnit | null = null;
      let bestDist = 420;
      for (const u of this.getTeamUnits(enemyTeam)) {
        if (!u.alive) continue;
        if (u.kind === 'player' && !this.isEnemyVisibleToTeam(u, m.team)) continue;
        const d = Math.hypot(u.x - m.x, u.y - m.y);
        // Prefer minions & structures over champions slightly
        const adj = u.kind === 'minion' ? d : u.kind === 'structure' ? d + 20 : d + 80;
        if (d <= 420 && adj < bestDist) {
          bestDist = adj;
          target = u;
        }
      }

      if (target) {
        const dist = Math.hypot(target.x - m.x, target.y - m.y);
        m.facing = Math.atan2(target.y - m.y, target.x - m.x);
        if (dist <= m.range + target.radius) {
          if (m.aaCooldown <= 0) {
            const effAs = m.as * (m.asSlowRemaining > 0 ? Math.max(0.3, 1 - m.asSlowPct) : 1);
            m.aaCooldown = 1 / effAs;
            if (m.minionType === 'melee') {
              applyDamage(this, m, target, m.ad, 'physical', 'minion');
            } else {
              this.projectiles.push({
                id: `proj_${this.nextEntityId++}`,
                kind: 'minion_shot',
                team: m.team,
                ownerId: m.id,
                ownerColor: m.team === 'blue' ? '#60a5fa' : '#f87171',
                targetId: target.id,
                x: m.x,
                y: m.y,
                vx: 0,
                vy: 0,
                speed: 780,
                radius: 4,
                damage: m.ad,
                dmgType: 'physical',
                sourceTag: 'minion',
              });
            }
          }
          continue;
        }
        const effMs = m.ms * (m.slowRemaining > 0 ? Math.max(0.3, 1 - m.slowPct) : 1);
        const step = Math.min(effMs * dt, dist);
        const nx = m.x + ((target.x - m.x) / dist) * step;
        const ny = m.y + ((target.y - m.y) / dist) * step;
        const clamped = clampToBridge(this, nx, ny, m.radius);
        m.x = clamped.x;
        m.y = clamped.y;
      } else {
        // March along bridge centerline toward enemy Nexus
        const goalX = m.team === 'blue' ? 2940 : 460;
        const goalY = BLUE_FOUNTAIN.spawnY;
        const dx = goalX - m.x;
        const dy = goalY - m.y;
        const dist = Math.hypot(dx, dy);
        if (dist > 10) {
          const effMs = m.ms * (m.slowRemaining > 0 ? Math.max(0.3, 1 - m.slowPct) : 1);
          const step = Math.min(effMs * dt, dist);
          m.x += (dx / dist) * step;
          m.y += (dy / dist) * step;
          m.facing = Math.atan2(dy, dx);
        }
      }
    }

    // Gentle minion separation so waves look crisp
    const arr = Array.from(this.minions.values());
    for (let i = 0; i < arr.length; i++) {
      for (let j = i + 1; j < arr.length; j++) {
        const a = arr[i];
        const b = arr[j];
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const d = Math.hypot(dx, dy);
        const min = a.radius + b.radius - 2;
        if (d > 0.01 && d < min) {
          const push = (min - d) * 0.25;
          const nx = dx / d;
          const ny = dy / d;
          a.x -= nx * push;
          a.y -= ny * push;
          b.x += nx * push;
          b.y += ny * push;
        }
      }
    }
  }

  private updateStructures(dt: number): void {
    for (const s of this.structures.values()) {
      if (!s.alive || s.structureType !== 'turret') continue;
      if (s.aaCooldown > 0) s.aaCooldown = Math.max(0, s.aaCooldown - dt);

      const enemyTeam = s.team === 'blue' ? 'red' : 'blue';

      // Validate current target
      let target = s.targetId ? this.getUnit(s.targetId) : null;
      if (
        !target ||
        !target.alive ||
        target.team !== enemyTeam ||
        (target.kind === 'player' && target.invisibleRemaining > 0) ||
        Math.hypot(target.x - s.x, target.y - s.y) > s.range + target.radius
      ) {
        target = null;
        s.targetId = null;
      }

      // Acquire new target: minions first, then champions
      if (!target) {
        let bestMinion: CombatUnit | null = null;
        let bestMinionD = Infinity;
        let bestChamp: CombatUnit | null = null;
        let bestChampD = Infinity;
        for (const u of this.getTeamUnits(enemyTeam)) {
          if (!u.alive || u.kind === 'structure') continue;
          if (u.kind === 'player' && u.invisibleRemaining > 0) continue;
          const d = Math.hypot(u.x - s.x, u.y - s.y);
          if (d <= s.range + u.radius) {
            if (u.kind === 'minion' && d < bestMinionD) {
              bestMinionD = d;
              bestMinion = u;
            } else if (u.kind === 'player' && d < bestChampD) {
              bestChampD = d;
              bestChamp = u;
            }
          }
        }
        target = bestMinion ?? bestChamp;
        s.targetId = target ? target.id : null;
      }

      if (target && s.aaCooldown <= 0) {
        s.aaCooldown = 1 / s.as;
        let dmg = s.ad;
        if (target.kind === 'player') {
          if (s.rampTargetId === target.id) {
            s.rampStacks = Math.min(3, s.rampStacks + 1);
          } else {
            s.rampTargetId = target.id;
            s.rampStacks = 0;
          }
          dmg *= 1 + s.rampStacks * 0.4;
        } else {
          s.rampTargetId = null;
          s.rampStacks = 0;
        }
        this.projectiles.push({
          id: `proj_${this.nextEntityId++}`,
          kind: 'turret_shot',
          team: s.team,
          ownerId: s.id,
          ownerColor: s.team === 'blue' ? '#93c5fd' : '#fca5a5',
          targetId: target.id,
          x: s.x,
          y: s.y - 38,
          vx: 0,
          vy: 0,
          speed: 920,
          radius: 9,
          damage: dmg,
          dmgType: 'physical',
          sourceTag: 'turret',
        });
      }
    }
  }

  private updateProjectiles(dt: number): void {
    const keep: ProjectileEntity[] = [];
    for (const pr of this.projectiles) {
      const target = this.getUnit(pr.targetId);
      if (!target || !target.alive) {
        continue;
      }
      const dx = target.x - pr.x;
      const dy = target.y - pr.y;
      const dist = Math.hypot(dx, dy);
      const step = pr.speed * dt;
      if (dist <= step + target.radius * 0.65) {
        // Projectile hit!
        const owner = this.getUnit(pr.ownerId);
        applyDamage(this, owner, target, pr.damage, pr.dmgType, pr.sourceTag);

        if (owner && owner.kind === 'player') {
          if (pr.applyVayneW) {
            applyVayneWStack(this, owner, target);
          }
          if (pr.kind === 'vayne_e' && pr.vayneEKnockback && target.alive) {
            startKnockback(
              this,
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
            applyCC(this, target, 'slow', pr.malphiteQDuration, pr.malphiteQSlow, owner.id);
            owner.hastePct = pr.malphiteQSlow;
            owner.hasteRemaining = pr.malphiteQDuration;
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
    this.projectiles = keep;
  }

  private buildSkillState(p: PlayerEntity, skill: 'Q' | 'W' | 'E' | 'R'): SnapshotSkillState {
    const rank = p.ranks[skill];
    const base: SnapshotSkillState = {
      rank,
      geometry: getSkillGeometry(p.championId, skill),
      cd: Number(p.cooldowns[skill].toFixed(2)),
      maxCd: Number(getSkillMaxCd(p, skill).toFixed(2)),
      manaCost: getSkillManaCost(p, skill),
      canLevelUp: canLevelUpSkill(p.level, p.ranks, p.skillPoints, skill),
    };
    if (p.championId === 'vayne') {
      if (skill === 'Q') {
        base.active = p.vayneQEmpowered;
        base.activeTimer = Number(p.vayneQEmpowerTimer.toFixed(1));
        base.waitingConsume = p.vayneQWaitingCd;
      } else if (skill === 'R') {
        base.active = p.vayneRRemaining > 0;
        base.activeTimer = Number(p.vayneRRemaining.toFixed(1));
      }
    } else if (p.championId === 'malphite') {
      if (skill === 'W') {
        base.active = p.malphiteWActiveTimer > 0;
        base.activeTimer = Number(p.malphiteWActiveTimer.toFixed(1));
      }
    } else if (p.championId === 'vi') {
      if (skill === 'Q') {
        base.active = p.viQCharging;
      } else if (skill === 'E') {
        base.charges = p.viECharges;
        base.maxCharges = VI_E.maxCharges;
        base.cd = Number(p.viERechargeTimer.toFixed(2));
        base.active = p.viEEmpowered;
        base.activeTimer = Number(p.viEEmpowerTimer.toFixed(1));
      }
    }
    return base;
  }

  private broadcastSnapshots(): void {
    const structuresSnap = Array.from(this.structures.values()).map((s) => ({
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
      invulnerable: getStructureInvulnerable(this, s),
      targetId: s.targetId,
    }));

    const minionsSnap = Array.from(this.minions.values()).map((m) => ({
      id: m.id,
      team: m.team,
      kind: m.minionType,
      radius: m.radius,
      x: Math.round(m.x),
      y: Math.round(m.y),
      z: Math.round(m.z),
      hp: Math.round(m.hp),
      maxHp: m.maxHp,
      facing: Number(m.facing.toFixed(2)),
      armorShredded: Number(m.armorShredRemaining.toFixed(1)),
      vayneWStacksBy: Object.fromEntries(m.vayneWStacksBy),
      viWStacksBy: Object.fromEntries(
        Array.from(m.viWStacksBy.entries()).map(([k, v]) => [k, v.count])
      ),
    }));

    const relicsSnap = this.relics.map((r) => ({
      id: r.id,
      x: r.x,
      y: r.y,
      available: r.available,
      respawnIn: Math.ceil(r.respawnTimer),
      healingActive: r.healingActive,
      healTimer: Number(r.healTimer.toFixed(2)),
      healRadius: RELIC_HEAL_RADIUS,
    }));

    const projectilesSnap = this.projectiles.map((pr) => ({
      id: pr.id,
      kind: pr.kind,
      team: pr.team,
      ownerColor: pr.ownerColor,
      x: Math.round(pr.x),
      y: Math.round(pr.y),
      vx: Math.round(pr.vx),
      vy: Math.round(pr.vy),
      radius: pr.radius,
    }));

    const joinedPlayers = Array.from(this.players.values()).filter((x) => x.joined);
    const playersNeeded = Math.max(1, Math.ceil(joinedPlayers.length / 2));

    for (const viewer of this.players.values()) {
      if (viewer.ws.readyState !== WebSocket.OPEN) continue;
      const viewerTeam = viewer.team;

      const visiblePlayers: SnapshotPlayer[] = [];
      for (const p of joinedPlayers) {
        // Respect Vayne R+Q invisibility & bush stealth strictly on the server!
        const visible = !viewer.joined || p.id === viewer.id || this.isEnemyVisibleToTeam(p, viewerTeam);
        if (!visible && p.alive) continue;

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

        visiblePlayers.push({
          id: p.id,
          username: p.username,
          championId: p.championId,
          championName: p.championName,
          team: p.team,
          themeColor: p.themeColor,
          x: Math.round(p.x),
          y: Math.round(p.y),
          z: Math.round(p.z),
          facing: Number(p.facing.toFixed(2)),
          anim: p.anim,
          radius: p.radius,
          animTimer: p.animTimer,
          castSkill: p.anim === 'cast' ? p.castSkill : undefined,
          dashKind: p.dash?.kind,
          dashProgress: p.dash ? Math.min(1,p.dash.traveled / Math.max(1,p.dash.maxDist)) : undefined,
          hp: Math.round(p.hp),
          maxHp: p.stats.maxHp,
          shield: Math.round(getTotalShield(p)),
          mp: Math.round(p.mp),
          maxMp: p.stats.maxMp,
          level: p.level,
          xp: Math.round(p.xp),
          xpToNext: XP_TO_NEXT[p.level] ?? 0,
          skillPoints: p.skillPoints,
          kills: p.kills,
          deaths: p.deaths,
          assists: p.assists,
          cs: p.cs,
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
          },
          skills: {
            Q: this.buildSkillState(p, 'Q'),
            W: this.buildSkillState(p, 'W'),
            E: this.buildSkillState(p, 'E'),
            R: this.buildSkillState(p, 'R'),
            passiveCd: Number(Math.max(0, passiveCd).toFixed(1)),
            passiveMaxCd: Number(passiveMaxCd.toFixed(1)),
            passiveActive:
              p.championId === 'malphite'
                ? hasMalphiteShield(p)
                : p.championId === 'vi'
                  ? hasViShield(p)
                  : false,
          },
          ccType: p.ccHardType ?? (p.slowRemaining > 0 ? 'slow' : p.asSlowRemaining > 0 ? 'as_slow' : null),
          ccRemaining: Number(
            Math.max(p.ccHardRemaining, p.slowRemaining, p.asSlowRemaining).toFixed(2)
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
          vayneWStacks: p.vayneWStacksBy.get(viewer.id) ?? 0,
          viWStacks: p.viWStacksBy.get(viewer.id)?.count ?? 0,
          vayneWStacksBy: Object.fromEntries(p.vayneWStacksBy),
          viWStacksBy: Object.fromEntries(
            Array.from(p.viWStacksBy.entries()).map(([k, v]) => [k, v.count])
          ),
        });
      }

      const snap: SnapshotMessage = {
        type: 'snapshot',
        tick: this.tick,
        time: Number(this.time.toFixed(1)),
        matchState: this.matchState,
        winner: this.winner,
        blueKills: this.blueKills,
        redKills: this.redKills,
        rematchVotes: this.rematchVotes.size,
        playersNeeded,
        players: visiblePlayers,
        minions: minionsSnap,
        structures: structuresSnap,
        projectiles: projectilesSnap,
        relics: relicsSnap,
        effects: this.effects,
      };
      this.sendJson(viewer.ws, snap);
    }
  }
}

export { VAYNE_Q };
