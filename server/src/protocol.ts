import type { ChampionId, SkillGeometry } from './champions.js';
import type { ThemeColorDef } from './constants.js';

export type Team = 'blue' | 'red';
export type SkillKey = 'Q' | 'W' | 'E' | 'R';
export type CCType = 'stun' | 'knockup' | 'knockback' | 'slow' | 'as_slow' | null;

export type ClientMessage =
  | {
      type: 'join';
      username: string;
      championId: ChampionId;
      team: 'auto' | Team;
      preferredColorId?: string;
    }
  | { type: 'change_color'; colorId: string }
  | { type: 'move'; x: number; y: number }
  | { type: 'attack'; targetId: string }
  | { type: 'attack_move'; x: number; y: number }
  | { type: 'stop' }
  | { type: 'cast'; skill: SkillKey; targetX?: number; targetY?: number; targetId?: string }
  | { type: 'cast_start'; skill: 'Q'; targetX: number; targetY: number }
  | { type: 'cast_aim'; targetX: number; targetY: number }
  | { type: 'cast_release'; skill: 'Q'; targetX: number; targetY: number }
  | { type: 'level_up'; skill: SkillKey }
  | { type: 'rematch' }
  | { type: 'ping'; t: number };

export interface LobbyPlayerDTO {
  id: string;
  username: string;
  championId: ChampionId;
  championName: string;
  team: Team;
  themeColor: ThemeColorDef;
  joined: boolean;
}

export interface SnapshotSkillState {
  geometry?: SkillGeometry;
  rank: number;
  cd: number;
  maxCd: number;
  manaCost: number;
  charges?: number;
  maxCharges?: number;
  active?: boolean;
  activeTimer?: number;
  canLevelUp: boolean;
  waitingConsume?: boolean;
}

export interface SnapshotPlayer {
  id: string;
  username: string;
  championId: ChampionId;
  championName: string;
  team: Team;
  themeColor: ThemeColorDef;
  x: number;
  y: number;
  z: number;
  facing: number;
  anim: 'idle' | 'walk' | 'attack' | 'cast' | 'dash' | 'dead';
  radius: number;
  animTimer: number;
  castSkill?: SkillKey;
  dashKind?: 'vayne_q' | 'malphite_r' | 'vi_q' | 'vi_r' | 'knockback';
  dashProgress?: number;
  hp: number;
  maxHp: number;
  shield: number;
  mp: number;
  maxMp: number;
  level: number;
  xp: number;
  xpToNext: number;
  skillPoints: number;
  kills: number;
  deaths: number;
  assists: number;
  cs: number;
  damageDealt: number;
  alive: boolean;
  respawnIn: number;
  stats: {
    ad: number;
    baseAd: number;
    bonusAd: number;
    armor: number;
    mr: number;
    as: number;
    ms: number;
    range: number;
  };
  skills: {
    Q: SnapshotSkillState;
    W: SnapshotSkillState;
    E: SnapshotSkillState;
    R: SnapshotSkillState;
    passiveCd: number;
    passiveMaxCd: number;
    passiveActive: boolean;
  };
  ccType: CCType;
  ccRemaining: number;
  unstoppable: boolean;
  invisible: boolean;
  inBush: boolean;
  vayneRRemaining: number;
  vayneQEmpowered: boolean;
  malphiteWActive: boolean;
  malphiteShieldActive: boolean;
  viPassiveShieldActive: boolean;
  viECharges: number;
  viEEmpowered: boolean;
  viWAsBuff: number;
  armorShredded: number;
  slowed: number;
  asSlowed: number;
  hasted: number;
  viQCharge: {
    active: boolean;
    elapsed: number;
    maxPowerTime: number;
    ratio: number;
    aimX: number;
    aimY: number;
  } | null;
  vayneWStacks: number; // stacks currently placed ON this unit by viewer/ally
  viWStacks: number; // stacks currently placed ON this unit by viewer/ally
  vayneWStacksBy: Record<string, number>;
  viWStacksBy: Record<string, number>;
}

export interface SnapshotMinion {
  id: string;
  team: Team;
  kind: 'melee' | 'caster';
  radius: number;
  x: number;
  y: number;
  z: number;
  hp: number;
  maxHp: number;
  facing: number;
  armorShredded: number;
  vayneWStacksBy: Record<string, number>;
  viWStacksBy: Record<string, number>;
}

export interface SnapshotStructure {
  id: string;
  team: Team;
  kind: 'turret' | 'nexus';
  x: number;
  y: number;
  radius: number;
  range: number;
  hp: number;
  maxHp: number;
  alive: boolean;
  invulnerable: boolean;
  targetId: string | null;
}

export interface SnapshotProjectile {
  id: string;
  kind: 'vayne_aa' | 'vayne_e' | 'malphite_q' | 'turret_shot' | 'minion_shot';
  team: Team;
  ownerColor: string;
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
}

export interface SnapshotRelic {
  id: string;
  x: number;
  y: number;
  available: boolean;
  respawnIn: number;
  healingActive: boolean;
  healTimer: number;
  healRadius: number;
}

export interface VfxEvent {
  id: number;
  kind:
    | 'dmg'
    | 'heal'
    | 'text'
    | 'vayne_tumble'
    | 'vayne_w_proc'
    | 'vayne_wall_slam'
    | 'vayne_r'
    | 'malphite_w_cone'
    | 'malphite_e'
    | 'malphite_r_impact'
    | 'malphite_shield_break'
    | 'vi_q_hit'
    | 'vi_w_proc'
    | 'vi_e_cone'
    | 'vi_r_slam'
    | 'vi_shield'
    | 'hit'
    | 'death'
    | 'turret_destroy'
    | 'level_up';
  x: number;
  y: number;
  x2?: number;
  y2?: number;
  angle?: number;
  radius?: number;
  color?: string;
  text?: string;
  dmgType?: 'physical' | 'magic' | 'true' | 'heal';
}

export interface SnapshotMessage {
  type: 'snapshot';
  tick: number;
  time: number;
  matchState: 'playing' | 'ended';
  winner: Team | null;
  blueKills: number;
  redKills: number;
  rematchVotes: number;
  playersNeeded: number;
  players: SnapshotPlayer[];
  minions: SnapshotMinion[];
  structures: SnapshotStructure[];
  projectiles: SnapshotProjectile[];
  relics: SnapshotRelic[];
  effects: VfxEvent[];
}

export interface KillFeedEvent {
  type: 'kill_feed';
  killerName: string;
  killerChamp: string;
  killerColor: string;
  killerTeam: Team | null;
  victimName: string;
  victimChamp: string;
  victimColor: string;
  victimTeam: Team;
  time: number;
}
