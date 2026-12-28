export type ChampionId = 'vayne' | 'malphite' | 'vi';
export type Team = 'blue' | 'red';
export type SkillKey = 'Q' | 'W' | 'E' | 'R';
export type CCType = 'stun' | 'knockup' | 'knockback' | 'slow' | 'as_slow' | null;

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
  structures: { id: string; team: Team; kind: 'turret' | 'nexus'; x: number; y: number; radius: number }[];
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
  kind: 'target' | 'dash' | 'ground' | 'area' | 'empower';
  range: number;
  radius?: number;
  minRange?: number;
  halfAngle?: number;
  bonusRange?: number;
  corridorRadius?: number;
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
  vayneWStacks: number;
  viWStacks: number;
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

export interface WelcomeMessage {
  type: 'welcome';
  playerId: string;
  assignedColor: ThemeColorDef;
  availableColors: ThemeColorDef[];
  lobbyPlayers: LobbyPlayerDTO[];
  usedColorIds: string[];
  mapConfig: MapConfig;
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

export const CHAMPION_META: Record<ChampionId, ChampionMeta> = {
  vayne: {
    id: 'vayne',
    name: '薇恩',
    title: '暗夜猎手',
    role: '射手 / 真伤收割',
    range: 550,
    skills: {
      P: {
        key: 'P',
        name: '暗夜猎手',
        shortDesc: '朝可见敌方英雄移动获+30移速',
        details: '向2000码内可见敌方英雄移动时获得+30移速；开启终极时刻(R)期间提升至+90移速。',
        stats: '移速加成: +30 / R期间 +90',
        castType: 'passive',
      },
      Q: {
        key: 'Q',
        name: '闪避突袭',
        shortDesc: '翻滚重置普攻，强化下次攻击',
        details: '朝光标方向短距离翻滚180世界单位（不能穿越障碍）并重置普攻，强化下次普攻造成额外物理伤害。冷却在强化普攻打出或3秒过期后开始计算。R期间翻滚结束获得1秒隐身（普攻/E破隐）。',
        stats: '耗蓝: 30 | CD: 6/5/4/3/2s | 额外伤害: 75/85/95/105/115% AD',
        range: 180,
        castType: 'direction',
      },
      W: {
        key: 'W',
        name: '圣银弩箭',
        shortDesc: '三环最大生命值真实伤害',
        details: '被动：对同一目标的第3次普攻或E技能造成基于最大生命值的真实伤害。切换目标会清空旧目标层数。',
        stats: '真实伤害: 6/7/8/9/10% 最大生命 (保底50~110, 小兵上限200)',
        castType: 'passive',
      },
      E: {
        key: 'E',
        name: '恶魔审判',
        shortDesc: '击退目标，钉墙眩晕1.5秒',
        details: '向指定敌人发射重弩，造成物理伤害并施加1层圣银弩箭，将其击退475码。若撞击桥边墙体/防御塔/水晶，造成额外150%物理伤害并眩晕1.5秒。',
        stats: '耗蓝: 90 | CD: 20/18/16/14/12s | 射程: 550',
        range: 550,
        castType: 'target',
      },
      R: {
        key: 'R',
        name: '终极时刻',
        shortDesc: '大幅提升攻击力、移速并获Q隐身',
        details: '获得额外攻击力，Q冷却大幅缩短且翻滚隐身1秒，被动移速提升至+90。参与击杀3秒内攻击过的敌方英雄可延长4秒持续时间（不超过初始上限）。',
        stats: '耗蓝: 80 | CD: 100/85/70s | 持续: 8/10/12s | +25/40/55 AD',
        castType: 'self',
      },
    },
  },
  malphite: {
    id: 'malphite',
    name: '石头人',
    title: '熔岩巨兽',
    role: '坦克 / 团控开团',
    range: 125,
    skills: {
      P: {
        key: 'P',
        name: '花岗岩护盾',
        shortDesc: '脱战自动生成10%生命护盾',
        details: '连续一段时间未受到伤害时，获得相当于10%最大生命值的永久岩石护盾。受到任何伤害（包括护盾吸收）都会重置冷却时间。',
        stats: '冷却: 8/7/6s (1/7/13级)',
        castType: 'passive',
      },
      Q: {
        key: 'Q',
        name: '地震碎片',
        shortDesc: '锁定投石并偷取目标移速',
        details: '滚动巨石命中指定敌人造成魔法伤害，减速目标并将等量移速加成转移给自身，持续3秒。',
        stats: '耗蓝: 70~90 | CD: 8s | 射程: 625 | 伤害: 70/120/170/220/270',
        range: 625,
        castType: 'target',
      },
      W: {
        key: 'W',
        name: '雷霆拍击',
        shortDesc: '被动护甲提升(护盾期3倍)，主动锥形顺劈',
        details: '被动：获得10/15/20/25/30%护甲加成（花岗岩护盾存续时变为3倍！）。主动：重置普攻，5秒内射程+50，首次攻击附带额外物理伤害及前方锥形裂地顺劈。',
        stats: '耗蓝: 30~50 | CD: 10/9.5/9/8.5/8s | 护甲加成: 10~30% (护盾期30~90%)',
        castType: 'self',
      },
      E: {
        key: 'E',
        name: '大地震颤',
        shortDesc: '400码震击伤害并大幅降低攻速',
        details: '猛击地面，对周围400码内所有敌人造成受护甲加成的魔法伤害，并降低其攻击速度3秒。',
        stats: '耗蓝: 50~70 | CD: 7s | 伤害: 70~230 (+40%护甲) | 减攻速: 30~50%',
        range: 400,
        castType: 'self',
      },
      R: {
        key: 'R',
        name: '势不可挡',
        shortDesc: '无法阻挡冲锋，范围击飞1.5秒',
        details: '不可阻挡地高速冲向目标区域（1000码），抵达后对325码内所有敌人造成魔法伤害并击飞1.5秒。',
        stats: '耗蓝: 100 | CD: 130/105/80s | 伤害: 200/300/400 | 击飞: 1.5s',
        range: 1000,
        castType: 'ground',
      },
    },
  },
  vi: {
    id: 'vi',
    name: '蔚',
    title: '皮城执法官',
    role: '战士 / 突进控制',
    range: 125,
    skills: {
      P: {
        key: 'P',
        name: '爆裂护盾',
        shortDesc: 'Q/E/R命中敌人获得12%生命护盾',
        details: '每当蔚的Q、E冲击波或R对敌人造成伤害时，若冷却就绪则生成12%最大生命值的护盾，持续3秒。每次触发W三环减少4秒冷却！',
        stats: '护盾: 12%最大生命 | 冷却: 14s→8s (随等级)',
        castType: 'passive',
      },
      Q: {
        key: 'Q',
        name: '强能冲拳',
        shortDesc: '蓄力冲刺，击退并眩晕首个英雄',
        details: '支持按住蓄力松开释放，或点按两次释放！蓄力期间自身减速15%，1.25秒达最大威力。冲锋穿透小兵并在首个敌方英雄处停下，造成随蓄力线性提升的物理伤害、1层W、击退并眩晕0.75秒。被硬控打断返还50%蓝并进入3秒CD。',
        stats: '耗蓝: 50~90 | CD: 12~6s | 距离: 250~725 | 眩晕: 0.75s',
        range: 725,
        castType: 'charge',
      },
      W: {
        key: 'W',
        name: '爆弹重拳',
        shortDesc: '三环破甲20%、加攻速、减被动CD',
        details: '被动：每目标独立计时(4s)。第3次攻击造成最大生命值物理伤害，削减目标20%护甲4秒，提升自身攻速4秒，并减少被动爆裂护盾4秒剩余冷却！',
        stats: '伤害: 4/5.5/7/8.5/10% (+1%/35额外AD) | 破甲: 20% | 攻速: +30~60%',
        castType: 'passive',
      },
      E: {
        key: 'E',
        name: '透体之劲',
        shortDesc: '双充能重置普攻并打出穿透冲击波',
        details: '最多存储2层充能。重置普攻并强化6秒内下次攻击(+50射程)，对目标身后600码45°锥形区域发射穿透冲击波，对主目标施加W层数并触发被动护盾。',
        stats: '耗蓝: 26~50 | 充能: 2层 (12~6s/层) | 间隔: 1s',
        range: 600,
        castType: 'self',
      },
      R: {
        key: 'R',
        name: '天霸横空烈轰',
        shortDesc: '不可阻挡锁定追踪，撞飞沿途敌人并扣篮击飞',
        details: '不可阻挡地锁定追击一名敌方英雄，撞开沿途敌人（造成75%伤害并击退0.5s），抵达目标后击飞1.3秒并重击造成高额物理伤害，触发被动护盾。',
        stats: '耗蓝: 100/125/150 | CD: 140/115/90s | 射程: 800 | 伤害: 150/275/400 (+90%额外AD)',
        range: 800,
        castType: 'target',
      },
    },
  },
};
