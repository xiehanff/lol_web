import type {DiagnosticSink} from './diagnosticLog.js';
import {BattleInputs} from './battleInputs.js';
import {FixedTickClock,TickMetrics} from './fixedTickLoop.js';
import {sendPacket} from './socketDelivery.js';
import {hasLeeQMark} from './leesinSkills.js';
import {hasSummonerMark} from './summonerSpells.js';
import {isUntargetable} from './heroKits.js';
import {bushVisibleToTeam,canTurretTarget} from './worldVisibility.js';
import {tagEffect,type EffectScope} from './effectVisibility.js';
import { WebSocket } from 'ws';
import {hasScoutVision,updateAbilityRuntime} from './heroRuntime.js';
import {
  VAYNE_Q,
  XP_TO_NEXT, XP_REWARDS, LEVEL_UP_MANA_RESTORE_PCT, resourceTypeOf
} from './champions.js';
import {
  computeStats
} from './combat.js';
import {
  DT,
  MINION_FIRST_WAVE,
  MINION_WAVE_INTERVAL,
  TICK_RATE,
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
  readonly inputs=new BattleInputs();
  private clock?:FixedTickClock;
  private readonly tickMetrics=new TickMetrics();
  private readonly frameMetrics=new TickMetrics();
  private readonly callbackMetrics=new TickMetrics();
  networkMetrics(){return {simulation:this.tickMetrics.summary(),snapshot:this.frameMetrics.summary(),callback:this.callbackMetrics.summary(),droppedMs:Math.round(this.clock?.droppedMs??0)};}
  takeNetworkWindow(){return {simulation:this.tickMetrics.takeWindow(),snapshot:this.frameMetrics.takeWindow(),callback:this.callbackMetrics.takeWindow(),droppedMs:Math.round(this.clock?.droppedMs??0),scheduler:this.clock?.takeWindow()??{maxWakeGapMs:0,catchupBatches:0,maxWakeAtMs:0}};}
  private loopTimer: NodeJS.Timeout | null = null;
  private running = false;

  constructor(readonly devToolsEnabled=false,private readonly log?:DiagnosticSink,private readonly roomId?:string) {
    this.resetWorld();
  }

  start(): void {
    if (this.loopTimer) return;
    this.running=true;
    this.clock=new FixedTickClock(1000/TICK_RATE,performance.now());
    const schedule=()=>{
      if(!this.running||!this.clock)return;
      this.loopTimer=setTimeout(()=>{
        this.loopTimer=null;
        if(!this.running||!this.clock)return;
        const steps=this.clock.advance(performance.now());
        if(steps){
          const callbackBegin=performance.now();
          for(let i=0;i<steps;i++){
            const begin=performance.now();this.step(DT,false);this.tickMetrics.record(performance.now()-begin);
          }
          const begin=performance.now();this.broadcastSnapshots();this.effects=[];this.frameMetrics.record(performance.now()-begin);this.callbackMetrics.record(performance.now()-callbackBegin);
        }
        schedule();
      },this.clock.nextDelayMs(performance.now()));
    };
    schedule();
  }

  stop(): void {
    this.running=false;
    if (this.loopTimer) {
      clearTimeout(this.loopTimer);
      this.loopTimer = null;
    }
  }

  resetWorld(): void { return roomLifecycle.resetWorld(this); }

  resetPlayerForMatch(p: PlayerEntity): void { return roomLifecycle.resetPlayerForMatch(this, p); }

  getUsedColorIds(excludePlayerId?: string): Set<string> { return roomLifecycle.getUsedColorIds(this, excludePlayerId); }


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

    return bushVisibleToTeam(this,target,viewerTeam);
  }

  switchTurretAggro(attacker: PlayerEntity, victim: PlayerEntity): void {
    for (const s of this.structures.values()) {
      if (s.team !== victim.team || !canTurretTarget(s,attacker)) continue;
      if (Math.hypot(victim.x - s.x, victim.y - s.y)>s.range+victim.radius+80)continue;
      const current=s.targetId?this.getUnit(s.targetId):null;
      // Aggro from champion damage supersedes minions, never a living valid
      // champion already tanking this tower (alternating damage must not reset ramp).
      if(current?.kind==='player'&&canTurretTarget(s,current))continue;
      if(s.targetId!==attacker.id){s.targetId=attacker.id;s.rampTargetId=null;s.rampStacks=0;}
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
        const manaBonus=resourceTypeOf(p.championId)==='mana'?p.stats.maxMp*LEVEL_UP_MANA_RESTORE_PCT:0;
        const manaBefore=p.mp;
        p.mp = Math.min(p.stats.maxMp, p.mp + (p.stats.maxMp - oldMaxMp) + manaBonus);
        const restored=Math.round(p.mp-manaBefore-(p.stats.maxMp-oldMaxMp));
        if(manaBonus>0&&restored>0)this.emitEffect({kind:'text',x:p.x,y:p.y-34,text:'蓝量 +'+restored,color:'#8bcaff'},{subjectId:p.id});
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
