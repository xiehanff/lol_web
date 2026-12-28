import type { WebSocket } from 'ws';
import type { ChampionId } from './champions.js';
import type { ThemeColorDef } from './constants.js';
import type { CCType, SkillKey, Team, VfxEvent } from './protocol.js';

export interface ShieldEntry {
  source: 'malphite_p' | 'vi_p' | 'other';
  amount: number;
  remaining: number; // Infinity for persistent until broken (Malphite passive)
}

export interface ActiveDash {
  kind: 'vayne_q' | 'malphite_r' | 'vi_q' | 'vi_r' | 'knockback';
  targetX: number;
  targetY: number;
  startX: number;
  startY: number;
  speed: number;
  elapsed: number;
  maxDuration: number;
  // Extra metadata
  dirX: number;
  dirY: number;
  maxDist: number;
  traveled: number;
  sourceId?: string;
  targetId?: string; // For Vi R
  chargeRatio?: number; // For Vi Q
  wallSlamPending?: boolean; // For Vayne E knockback
  wallSlamBonusDmg?: number;
  hitIds?: Set<string>;
}

export interface PendingCast {
  skill: SkillKey;
  targetId: string;
}

export interface ComputedStats {
  maxHp: number;
  maxMp: number;
  baseAd: number;
  bonusAd: number;
  ad: number;
  armor: number;
  mr: number;
  as: number;
  ms: number;
  range: number;
}

export interface PlayerEntity {
  kind: 'player';
  id: string;
  ws: WebSocket;
  joined: boolean;
  username: string;
  championId: ChampionId;
  championName: string;
  team: Team;
  themeColor: ThemeColorDef;

  x: number;
  y: number;
  z: number;
  radius: number;
  facing: number;
  anim: 'idle' | 'walk' | 'attack' | 'cast' | 'dash' | 'dead';
  animTimer: number;
  castSkill?: SkillKey;

  hp: number;
  mp: number;
  level: number;
  xp: number;
  skillPoints: number;
  ranks: { Q: number; W: number; E: number; R: number };
  cooldowns: { Q: number; W: number; E: number; R: number };

  kills: number;
  deaths: number;
  assists: number;
  cs: number;
  damageDealt: number;
  alive: boolean;
  respawnTimer: number;

  // Orders
  moveTarget: { x: number; y: number } | null;
  attackTargetId: string | null;
  attackMoveTarget: { x: number; y: number } | null;
  pendingCast: PendingCast | null;
  aaCooldown: number;
  aaWindup: number;
  aaWindupTargetId: string | null;
  aaEmpoweredSnapshot: boolean;

  // Status & buffs
  shields: ShieldEntry[];
  ccHardType: 'stun' | 'knockup' | 'knockback' | null;
  ccHardRemaining: number;
  ccHardTotal: number;
  slowPct: number;
  slowRemaining: number;
  asSlowPct: number;
  asSlowRemaining: number;
  hastePct: number;
  hasteRemaining: number;
  armorShredRemaining: number;
  unstoppable: boolean;
  invisibleRemaining: number;
  inBush: boolean;
  bushRevealTimer: number;
  lastDamagedTime: number;

  // Movement physics
  dash: ActiveDash | null;
  knockback: ActiveDash | null;

  // Damage tracking for assists & Vayne R
  recentDamagers: Map<string, number>; // attackerId -> gameTime
  recentVictimsDamaged: Map<string, number>; // victimId -> gameTime

  // Vayne state
  vayneQEmpowered: boolean;
  vayneQEmpowerTimer: number;
  vayneQWaitingCd: boolean;
  vayneRRemaining: number;
  vayneRMaxDuration: number;
  vayneWCurrentTargetId: string | null;
  vayneWStacksOnTarget: number;

  // Malphite state
  malphitePassiveTimer: number; // Counts down to shield recharge
  malphiteWActiveTimer: number;
  malphiteWFirstHitReady: boolean;

  // Vi state
  viPassiveCd: number;
  viQCharging: boolean;
  viQChargeElapsed: number;
  viQAimX: number;
  viQAimY: number;
  viECharges: number;
  viERechargeTimer: number;
  viECastDelay: number;
  viEEmpowered: boolean;
  viEEmpowerTimer: number;
  viWAsBuffTimer: number;
  viWAsBuffPct: number;

  // W stacks placed ON this entity (map attackerId -> { count, timer })
  vayneWStacksBy: Map<string, number>;
  viWStacksBy: Map<string, { count: number; timer: number }>;

  stats: ComputedStats;
}

export interface MinionEntity {
  kind: 'minion';
  id: string;
  team: Team;
  minionType: 'melee' | 'caster';
  x: number;
  y: number;
  z: number;
  radius: number;
  facing: number;
  hp: number;
  maxHp: number;
  ad: number;
  armor: number;
  mr: number;
  range: number;
  as: number;
  ms: number;
  aaCooldown: number;
  alive: boolean;
  ccHardType: 'stun' | 'knockup' | 'knockback' | null;
  ccHardRemaining: number;
  slowPct: number;
  slowRemaining: number;
  asSlowPct: number;
  asSlowRemaining: number;
  armorShredRemaining: number;
  knockback: ActiveDash | null;
  vayneWStacksBy: Map<string, number>;
  viWStacksBy: Map<string, { count: number; timer: number }>;
  recentDamagers: Map<string, number>;
}

export interface StructureEntity {
  kind: 'structure';
  id: string;
  team: Team;
  structureType: 'turret' | 'nexus';
  x: number;
  y: number;
  radius: number;
  hp: number;
  maxHp: number;
  armor: number;
  mr: number;
  range: number;
  ad: number;
  as: number;
  aaCooldown: number;
  alive: boolean;
  targetId: string | null;
  rampStacks: number; // Turret ramping damage vs champions
  rampTargetId: string | null;
  lastAggroSwap: number;
}

export type CombatUnit = PlayerEntity | MinionEntity | StructureEntity;

export interface ProjectileEntity {
  id: string;
  kind: 'vayne_aa' | 'vayne_e' | 'malphite_q' | 'turret_shot' | 'minion_shot';
  team: Team;
  ownerId: string;
  ownerColor: string;
  targetId: string;
  x: number;
  y: number;
  vx: number;
  vy: number;
  speed: number;
  radius: number;
  damage: number;
  dmgType: 'physical' | 'magic' | 'true';
  sourceTag: string;
  // Special flags
  empowered?: boolean;
  applyVayneW?: boolean;
  vayneEBonusDmg?: number;
  vayneEKnockback?: number;
  malphiteQSlow?: number;
  malphiteQDuration?: number;
}

export interface RelicEntity {
  id: string;
  x: number;
  y: number;
  available: boolean;
  respawnTimer: number;
  healingActive: boolean;
  healTimer: number;
  healTriggerTeam: Team | null;
}

export interface GameRoomContext {
  time: number;
  tick: number;
  players: Map<string, PlayerEntity>;
  minions: Map<string, MinionEntity>;
  structures: Map<string, StructureEntity>;
  projectiles: ProjectileEntity[];
  relics: RelicEntity[];
  effects: VfxEvent[];
  nextEffectId: number;
  nextEntityId: number;
  blueKills: number;
  redKills: number;
  matchState: 'playing' | 'ended';
  winner: Team | null;
  rematchVotes: Set<string>;
  emitEffect(event: Omit<VfxEvent, 'id'>): void;
  getUnit(id: string): CombatUnit | null;
  getTeamUnits(team: Team): CombatUnit[];
  broadcastKillFeed(killer: CombatUnit | null, victim: PlayerEntity): void;
  switchTurretAggro(attacker: PlayerEntity, victim: PlayerEntity): void;
  isEnemyVisibleToTeam(target: PlayerEntity, viewerTeam: Team): boolean;
  grantXp(team: Team, x: number, y: number, amount: number, killerId?: string): void;
}
