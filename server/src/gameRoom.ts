import type {DiagnosticSink} from './diagnosticLog.js';
import {BattleInputs} from './battleInputs.js';
import {FixedTickClock,TickMetrics} from './fixedTickLoop.js';
import {sendPacket} from './socketDelivery.js';
import {hasLeeQMark} from './leesinSkills.js';
import {hasSummonerMark} from './summonerSpells.js';
import {isUntargetable} from './heroKits.js';
import {tagEffect,type EffectScope} from './effectVisibility.js';
import { WebSocket } from 'ws';
import {hasScoutVision,updateAbilityRuntime} from './heroRuntime.js';
import {
  VAYNE_Q,
  XP_TO_NEXT, XP_REWARDS
} from './champions.js';
import {
  computeStats
} from './combat.js';
import {
  BUSHES,
  DT,
  MINION_FIRST_WAVE,
  MINION_WAVE_INTERVAL,
  TICK_RATE,
  type ThemeColorDef
} from './constants.js';
import type {
  KillFeedEvent,
  LobbyPlayerDTO,
  SnapshotSkillState,
  Team,
  VfxEvent
} from './protocol.js';
import * as roomLifecycle from './roomLifecycle.js';
import * as roomMessages from './roomMessages.js';
import * as roomPlayers from './roomPlayers.js';
import * as roomSnapshots from './roomSnapshots.js';
import * as roomWorld from './roomWorld.js';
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

  nextWaveTime = MINION_FIRST_WAVE;
  waveCount=0;
  customColorIdx = 1;
  readonly inputs=new BattleInputs();
  private clock?:FixedTickClock;
  private readonly tickMetrics=new TickMetrics();
  private readonly frameMetrics=new TickMetrics();
  private readonly callbackMetrics=new TickMetrics();
  networkMetrics(){return {simulation:this.tickMetrics.summary(),snapshot:this.frameMetrics.summary(),callback:this.callbackMetrics.summary(),droppedMs:Math.round(this.clock?.droppedMs??0)};}
  takeNetworkWindow(){return {simulation:this.tickMetrics.takeWindow(),snapshot:this.frameMetrics.takeWindow(),callback:this.callbackMetrics.takeWindow(),droppedMs:Math.round(this.clock?.droppedMs??0),scheduler:this.clock?.takeWindow()??{maxWakeGapMs:0,catchupBatches:0,maxWakeAtMs:0}};}
  private loopTimer: NodeJS.Timeout | null = null;

  constructor(readonly devToolsEnabled=false,private readonly log?:DiagnosticSink,private readonly roomId?:string) {
    this.resetWorld();
  }

  start(): void {
    if (this.loopTimer) return;
    this.clock=new FixedTickClock(1000/TICK_RATE,performance.now());
    this.loopTimer=setInterval(()=>{
      const steps=this.clock!.advance(performance.now());
      if(!steps)return;
      const callbackBegin=performance.now();
      for(let i=0;i<steps;i++){
        const begin=performance.now();this.step(DT,false);this.tickMetrics.record(performance.now()-begin);
      }
      const begin=performance.now();this.broadcastSnapshots();this.effects=[];this.frameMetrics.record(performance.now()-begin);this.callbackMetrics.record(performance.now()-callbackBegin);
    },Math.floor(1000/TICK_RATE/2));
  }

  stop(): void {
    if (this.loopTimer) {
      clearInterval(this.loopTimer);
      this.loopTimer = null;
    }
  }

  resetWorld(): void { return roomLifecycle.resetWorld(this); }

  resetPlayerForMatch(p: PlayerEntity): void { return roomLifecycle.resetPlayerForMatch(this, p); }

  getUsedColorIds(excludePlayerId?: string): Set<string> { return roomLifecycle.getUsedColorIds(this, excludePlayerId); }

  allocateColor(preferredId?: string, excludePlayerId?: string): ThemeColorDef { return roomLifecycle.allocateColor(this, preferredId, excludePlayerId); }

  pickAutoTeam(): Team { return roomLifecycle.pickAutoTeam(this); }

  handleConnect(ws: WebSocket,devAllowed=false): string { return roomLifecycle.handleConnect(this, ws,devAllowed); }

  handleDisconnect(playerId: string): void { return roomMessages.handleDisconnect(this, playerId); }

  handleMessage(playerId: string, raw: string): void { return roomMessages.handleMessage(this, playerId, raw); }

  getLobbyPlayers(): LobbyPlayerDTO[] { return roomMessages.getLobbyPlayers(this); }

  broadcastLobby(): void { return roomMessages.broadcastLobby(this); }

  emitEffect(event: Omit<VfxEvent, 'id'>, scope?: EffectScope): void {
    const evt:VfxEvent={ ...event, id: this.nextEffectId++ };
    tagEffect(evt,scope);
    this.effects.push(evt);
  }

  getUnit(id: string): CombatUnit | null {
    return this.players.get(id) ?? this.minions.get(id) ?? this.structures.get(id) ?? null;
  }

  getTeamUnits(team: Team): CombatUnit[] {
    const list: CombatUnit[] = [];
    for (const p of this.players.values()) {
      if (p.joined && p.team === team && p.alive&&!isUntargetable(p)) list.push(p);
    }
    for (const m of this.minions.values()) {
      if (m.team === team && m.alive) list.push(m);
    }
    for (const s of this.structures.values()) {
      if (s.team === team && s.alive) list.push(s);
    }
    return list;
  }

  isEnemyVisibleToTeam(target: PlayerEntity, viewerTeam: Team,ignoreUntargetable=false): boolean {
    if (target.team === viewerTeam) return true;
    if (!target.alive||(!ignoreUntargetable&&isUntargetable(target))) return false;
    if([...this.players.values()].some(p=>p.team===viewerTeam&&(hasSummonerMark(p,target.id)||hasLeeQMark(p,target.id))))return true;
    if (target.invisibleRemaining > 0) return false; // Vayne R+Q invisibility
    if (target.bushRevealTimer > 0 || hasScoutVision(this,target,viewerTeam)) return true;

    // Check if any alive allied champion is in the same bush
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
        if (s.targetId !== attacker.id) {
          s.targetId = attacker.id;
        }
      }
    }
  }

  grantXp(team: Team, x: number, y: number, amount: number, killerId?: string): void {
    const eligible: PlayerEntity[] = [];
    for (const p of this.players.values()) {
      if (!p.joined || !p.alive || p.team !== team||p.trainingDummy) continue;
      if (p.id === killerId || Math.hypot(p.x - x, p.y - y) <= XP_REWARDS.nearbyRange) {
        eligible.push(p);
      }
    }
    if (eligible.length === 0) return;
    const share = amount / Math.max(1, eligible.length * XP_REWARDS.shareFactor);
    for (const p of eligible) {
      this.addPlayerXp(p, share);
    }
  }

  addPlayerXp(p: PlayerEntity, amount: number): void {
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
      if(p.alive){
        p.hp = Math.min(p.stats.maxHp, p.hp + (p.stats.maxHp - oldMaxHp));
        p.mp = Math.min(p.stats.maxMp, p.mp + (p.stats.maxMp - oldMaxMp));
      }
      this.emitEffect({
        kind: 'level_up',
        x: p.x,
        y: p.y,
        radius: 56,
        color: '#fde047',
      },{subjectId:p.id});
      this.emitEffect({
        kind: 'text',
        x: p.x,
        y: p.y - 56,
        text: `升级 Lv.${p.level}!`,
        color: '#fef08a',
      },{subjectId:p.id});
      req = XP_TO_NEXT[p.level] ?? 0;
    }
    if(p.level>=18)p.xp=0;
  }

  broadcastKillFeed(killer: CombatUnit | null,victim:PlayerEntity,assistants:PlayerEntity[],multiKill:number):void {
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
      assistants:assistants.map(p=>({name:p.username,champion:p.championName,team:p.team,color:p.themeColor.hex})),
      multiKill,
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
    for (const p of this.players.values()) if(p.joined)this.sendJson(p.ws,evt);
  }

  sendJson(ws: WebSocket, obj: unknown): boolean {
    return sendPacket(ws,obj);
  }

  step(dt: number, publish=true): void {
    this.tick += 1;
    if (this.matchState === 'playing') {
      this.inputs.drain((id,socket)=>this.players.get(id)?.ws===socket&&socket.readyState===WebSocket.OPEN,
        (id,input)=>{try{roomMessages.applyBattleMessage(this,id,input);}catch(error){this.log?.('battle_input_error',{roomId:this.roomId,playerId:id,tick:this.tick,errorType:error instanceof Error?error.name:'unknown'},'error');console.warn('Battle input failed');}});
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
      updateAbilityRuntime(this,dt);
    }

    // Broadcast snapshots every tick (30Hz)
    if(publish){this.broadcastSnapshots();this.effects=[];}
  }

  private spawnMinionWave(): void { return roomWorld.spawnMinionWave(this); }

  private updateRelics(dt: number): void { return roomWorld.updateRelics(this, dt); }

  private updatePlayer(p: PlayerEntity, dt: number): void { return roomPlayers.updatePlayer(this, p, dt); }

  firePlayerAutoAttack(p: PlayerEntity, target: CombatUnit, _snapshotFlag: boolean): void { return roomPlayers.firePlayerAutoAttack(this, p, target, _snapshotFlag); }

  findAutoTargetForPlayer(p: PlayerEntity, range: number): CombatUnit | null { return roomPlayers.findAutoTargetForPlayer(this, p, range); }

  private updateMinions(dt: number): void { return roomWorld.updateMinions(this, dt); }

  private updateStructures(dt: number): void { return roomWorld.updateStructures(this, dt); }

  private updateProjectiles(dt: number): void { return roomWorld.updateProjectiles(this, dt); }

  buildSkillState(p: PlayerEntity, skill: 'Q' | 'W' | 'E' | 'R'): SnapshotSkillState { return roomSnapshots.buildSkillState(this, p, skill); }

  private broadcastSnapshots(): void { return roomSnapshots.broadcastSnapshots(this); }
}

export { VAYNE_Q };
