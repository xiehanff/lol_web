export type ChampionId = 'vayne' | 'malphite' | 'vi' | 'blitzcrank' | 'lux' | 'ashe' | 'annie' | 'xinzhao' | 'garen' | 'leesin' | 'swain' | 'ahri' | 'lucian' | 'missfortune' | 'jinx' | 'tryndamere' | 'pantheon' | 'syndra' | 'veigar' | 'akali' | 'masteryi' | 'maokai' | 'leona' | 'morgana' | 'braum' | 'talon' | 'janna' | 'ezreal';
export type Team = 'blue' | 'red';
export type MinionKind='melee'|'caster'|'cannon'|'super';
export type SkillKey = 'Q' | 'W' | 'E' | 'R';
export type SummonerId = 'flash'|'ghost'|'barrier'|'exhaust'|'snowball';
export type SummonerSlot = 'D'|'F';
export type ActionKey = SkillKey|SummonerSlot;
export type CCType = 'stun' | 'knockup' | 'knockback' | 'slow' | 'as_slow' | 'root' | 'silence' | 'charm' | 'blind' | null;
export type CombatStatusKind=Exclude<CCType,null>|'haste'|'shield'|'magicShield'|'unstoppable'|'untargetable'|'undying'|'ad_down'|'exhaust'|'controlShield'|'resistance';
export interface SnapshotStatus{kind:CombatStatusKind;remaining?:number;amount?:number;}

export interface ThemeColorDef {
  id: string;
  name: string;
  hex: string;
  light: string;
  dark: string;
}

export interface MapConfig {
  worldW: number;
  worldH: number;
  bridgeTop: number;
  bridgeBottom: number;
  bridgeLeft: number;
  bridgeRight: number;
  blueFountain: { x1: number; y1: number; x2: number; y2: number; spawnX: number; spawnY: number };
  redFountain: { x1: number; y1: number; x2: number; y2: number; spawnX: number; spawnY: number };
  bushes: { id: string; x: number; y: number; w: number; h: number }[];
  relics: { id: string; x: number; y: number }[];
  structures: { id: string; team: Team; kind: 'turret' | 'nexus' | 'inhibitor'; x: number; y: number; radius: number }[];
}

export interface LobbyPlayerDTO {
  id: string;
  username: string;
  championId: ChampionId;
  championName: string;
  team: Team;
  themeColor: ThemeColorDef;
  joined: boolean;
}

export interface SkillGeometry {
  kind: 'target' | 'dash' | 'ground' | 'area' | 'empower' | 'line' | 'cone';
  range: number;
  radius?: number;
  minRange?: number;
  halfAngle?: number;
  bonusRange?: number;
  corridorRadius?: number;
  closeRadius?:number;
  secondaryRange?:number;
  knockbackDistance?:number;
  trapCount?:number;
  trapSpacing?:number;
  innerRadius?:number;
  laneSnapAngleDeg?:number;
  branchRadius?:number;
  branchCount?:number;
  shieldOffset?:number;
  shieldHalfWidth?:number;
  wallMargin?:number;
}
export interface SnapshotSkillState {
  moveWhileCasting?:boolean;
  heldKind?:'sphere'|'minion';
  heldMinionKind?:MinionKind;
  geometry?: SkillGeometry;
  markedCast?: {targetId:string;range:number};
  aimAngle?:number;
  aimDistance?:number;
  chargeRatio?:number;
  rank: number;
  cd: number;
  maxCd: number;
  manaCost: number;
  charges?: number;
  maxCharges?: number;
  active?: boolean;
  activeTimer?: number;
  activeDuration?: number;
  canLevelUp: boolean;
  waitingConsume?: boolean;
}

export interface SnapshotSummonerState {
  id:SummonerId;
  name:string;
  description:string;
  cd:number;
  maxCd:number;
  active?:boolean;
  activeTimer?:number;
  activeDuration?:number;
  geometry?:SkillGeometry;
  markedCast?:{targetId:string;range:number};
}

export interface SnapshotPlayer {
  summonerSpells?:Record<SummonerSlot,SnapshotSummonerState>;
  statuses?:SnapshotStatus[];
  magicShield?:number;
  trainingDummy?:boolean;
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
  ranged?:boolean;
  untargetable?:boolean;
  deathVisual?:boolean;
  resourceType?:'mana'|'energy'|'rage'|'none';
  heroMark?:string;
  heroMarks?:string[];
  braumStacks?:number;
  braumMaxStacks?:number;
  attackPhase?: 'windup' | 'attack' | 'recover';
  attackEmpowered?: boolean;
  talonAttackArt?: {normalTick?:number;preQTick?:number;qTick?:number;recoveryUntilTick?:number};
  castSkill?: SkillKey;
  dashKind?: 'vayne_q' | 'malphite_r' | 'vi_q' | 'vi_r' | 'knockback' | 'hero_dash';
  dashProgress?: number;
  tryndESpin?:boolean;
  dashAngle?:number;
  leeArtAction?:'dashQ'|'dashW'|'castE2';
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
  turretKills:number;
  turretAssists:number;
  growthPoints:number;
  cs: number;
  cannonCs:number;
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
    critChancePct:number;
    abilityHaste:number;
    skillAmpPct:number;
    cooldownReductionPct:number;
  };
  skills: {
    Q: SnapshotSkillState;
    W: SnapshotSkillState;
    E: SnapshotSkillState;
    R: SnapshotSkillState;
    passiveCd: number;
    passiveMaxCd: number;
    passiveActive: boolean;
    passiveStacks?:number;
    passiveMaxStacks?:number;
    passiveTimer?:number;
    passiveBonusDamage?:number;
    passiveBonusRange?:number;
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
  /** Authority attack-animation cue, survives E consumption on hit. */
  viEAttack?: boolean;
  blitzEAttack?: boolean;
  syndraArtCast?: {skill:'Q'|'W'|'E'|'R';facing:number};
  lucianQArtFacing?:number;
  luxRArtFacing?:number;
  veigarArtCast?: {skill:'Q'|'W'|'E'|'R';facing:number};
  instantArtCast?: {skill:'Q'|'W'|'E'|'R';facing:number};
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
  vayneWStacks: number;
  viWStacks: number;
  vayneWStacksBy: Record<string, number>;
  viWStacksBy: Record<string, number>;
}

export interface SnapshotMinion {
  statuses?:SnapshotStatus[];
  ccType?:CCType;
  ccRemaining?:number;
  summon?:'tibbers';
  summonAuraRadius?:number;
  summonRemaining?:number;
  heroMark?:string;
  heroMarks?:string[];
  braumStacks?:number;
  braumMaxStacks?:number;
  lastHit?:boolean;
  armor: number;
  attackProgress: number;
  id: string;
  team: Team;
  kind: MinionKind;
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
  ezrealMarked?:boolean;
  id: string;
  team: Team;
  kind: 'turret' | 'nexus' | 'inhibitor';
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

export interface ProjectileLaunch {tick:number;x:number;y:number;fromCaster:boolean;facing?:number;distance?:number;championId?:ChampionId;targetKind?:'player'|'minion'|'structure';aimDistance?:number;returnOrigin?:{visual:string;facing:number;distance:number;aimDistance:number;traveled:number}}
export interface SnapshotProjectile {
  previousProjectileId?:string; // Public predecessor of an immediate return flight.
  parkedBladeId?:string; // Public stationary blade replaced by this return flight.
  visualHeight?:number;
  launch?:ProjectileLaunch;
  endedAtTick?:number;
  id: string;
  kind: 'vayne_aa' | 'vayne_e' | 'malphite_q' | 'turret_shot' | 'minion_shot' | 'hero_homing' | 'hero_aa' | 'hero_skillshot';
  visual?:string;
  ownerId?:string;
  team: Team;
  ownerColor: string;
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
}

export interface SnapshotZone {
  angle?:number;
  visualHeight?:number;
  armed?:boolean;
  ownerId?:string;
  linkedTargetIds?:string[];id:string;team:Team;visual:string;color:string;x:number;y:number;radius:number;remaining:number;duration:number;}

export interface SnapshotRelic {
  id: string;
  x: number;
  y: number;
  available: boolean;
  respawnIn: number;
  healingActive: boolean;
  healTimer: number;
  healRadius: number;
  pickupRadius: number;
}

export interface VfxEvent {
  visual?:string;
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
    | 'vi_q_blocked'
    | 'vi_q_hit'
    | 'vi_w_proc'
    | 'vi_e_cone'
    | 'vi_r_slam'
    | 'vi_shield'
    | 'hit'
    | 'death'
    | 'turret_destroy'
    | 'level_up'
    | 'hero_area' | 'hero_line' | 'hero_cone';
  x: number;
  y: number;
  x2?: number;
  y2?: number;
  aimDistance?:number;
  angle?: number;
  halfAngle?: number;
  radius?: number;
  color?: string;
  text?: string;
  duration?:number;
  telegraph?:boolean;
  dmgType?: 'physical' | 'magic' | 'true' | 'heal';
  critical?:boolean;
}

export interface PredictionState {
  /** Owned by the viewer only; never exposes another player's input. */
  allowed:boolean;
  target:{x:number;y:number}|null;
}
export interface BattleEffectsMessage {type:'battle_effects';epoch:number;tick:number;effects:VfxEvent[];projectileEnds?:SnapshotProjectile[];}
/** Public scoreboard rows are independent of fog-filtered world entities.
 * No coordinates, health, status, skills, input or vision information. */
export type ScoreboardPlayer=Pick<SnapshotPlayer,'id'|'username'|'championId'|'championName'|'team'|'themeColor'|'level'|'kills'|'deaths'|'assists'|'turretKills'|'turretAssists'|'growthPoints'|'cs'|'cannonCs'|'damageDealt'>;

export interface SnapshotMessage {
  type: 'snapshot';
  inputAck?:number;
  prediction?:PredictionState;
  training?: {noCooldown:boolean;infiniteResource:boolean;dummies:number};
  tick: number;
  time: number;
  matchState: 'playing' | 'ended';
  winner: Team | null;
  blueKills: number;
  redKills: number;
  rematchVotes: number;
  playersNeeded: number;
  players: SnapshotPlayer[];
  scoreboard?:ScoreboardPlayer[];
  minions: SnapshotMinion[];
  structures: SnapshotStructure[];
  projectiles: SnapshotProjectile[];
  /** Recent authoritative terminal positions for delayed visual playback only. */
  projectileEnds?: SnapshotProjectile[];
  zones?:SnapshotZone[];
  relics: SnapshotRelic[];
  effects: VfxEvent[];
}

export interface WelcomeMessage {
  type: 'welcome';
  devToolsEnabled?:boolean;
  playerId: string;
  assignedColor: ThemeColorDef;
  availableColors: ThemeColorDef[];
  lobbyPlayers: LobbyPlayerDTO[];
  usedColorIds: string[];
  mapConfig: MapConfig;
  champions: Record<ChampionId, ChampionMeta>;
}

export interface LobbyUpdateMessage {
  type: 'lobby_update';
  players: LobbyPlayerDTO[];
  usedColorIds: string[];
}

export interface JoinedMessage {
  type: 'joined';
  playerId: string;
  team: Team;
  championId: ChampionId;
  championName: string;
  themeColor: ThemeColorDef;
  username: string;
}

export interface KillFeedEvent {
  type: 'kill_feed';
  assistants:{name:string;champion:string;team:Team;color:string}[];
  multiKill:number;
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

export interface SkillMeta {
  key: 'P' | 'Q' | 'W' | 'E' | 'R';
  name: string;
  shortDesc: string;
  details: string;
  stats: string;
  range?: number;
  castType: 'passive' | 'direction' | 'target' | 'self' | 'ground' | 'charge';
}

export interface ChampionMeta {
  id: ChampionId;
  name: string;
  title: string;
  role: string;
  range: number;
  skills: Record<'P' | 'Q' | 'W' | 'E' | 'R', SkillMeta>;
}




// Guest identity and waiting-room state. Room member identity remains stable
// across socket reconnections; playerId exists only after battle entry.
export interface OnlinePlayer {guestId:string;username:string;}
export interface RoomMember {
  guestId:string;
  username:string;
  team:Team;
  championId:ChampionId;
  summoners:[SummonerId,SummonerId];
  /** @deprecated Fixed team colors; ignored by server. */ preferredColorId?:string;
  ready:boolean;
  connected:boolean;
  loaded?:boolean;
  playerId?:string;
}
export interface RoomSummary {
  id:string;name:string;status:'waiting'|'loading'|'playing'|'ended';hostId:string;
  memberCount:number;connectedCount:number;playingCount:number;maxMembers:number;canResume?:boolean;
}
export interface RoomState {
  id:string;name:string;status:RoomSummary['status'];hostId:string;
  members:RoomMember[];revision:number;maxMembers:number;training?:boolean;loadingId?:string;
}
export interface LobbyWelcomeMessage {
  type:'lobby_welcome';snapshotProtocol:number;version?:string;guestId:string;resumeToken:string;resumed:boolean;username:string;
  rooms:RoomSummary[];onlinePlayers?:OnlinePlayer[];room:RoomState|null;champions:Record<ChampionId,ChampionMeta>;
  mapConfig:MapConfig;availableColors:ThemeColorDef[];devToolsEnabled?:boolean;
}
export type LobbyServerMessage=LobbyWelcomeMessage
  |{type:'guest_updated';username:string}
  |{type:'room_list';rooms:RoomSummary[]}
  |{type:'online_players';players:OnlinePlayer[]}
  |{type:'room_state';room:RoomState|null}
  |{type:'lobby_error';code:string;message:string;action?:string};
export type LobbyClientMessage=
  |{type:'hello';snapshotProtocol:number;resumeToken?:string;recoverToken?:string}
  |{type:'guest_name';username:string}
  |{type:'room_create';name?:string;training?:boolean}
  |{type:'room_join';roomId:string}
  |{type:'room_leave'}
  |{type:'room_config';team?:Team|'auto';championId?:ChampionId;summoners?:[SummonerId,SummonerId];/** @deprecated Fixed team colors; ignored by server. */ preferredColorId?:string}
  |{type:'room_ready';ready:boolean}
  |{type:'room_start'}
  |{type:'room_loaded';loadingId:string}
  |{type:'room_list_request'};
