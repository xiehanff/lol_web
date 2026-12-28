export type ChampionId = 'vayne' | 'malphite' | 'vi';

export interface ChampionStatsDef {
  id: ChampionId;
  name: string;
  title: string;
  range: number;
  radius: number;
  ms: number;
  hp: number;
  hpPerLv: number;
  mp: number;
  mpPerLv: number;
  hpRegen: number;
  hpRegenPerLv: number;
  mpRegen: number;
  mpRegenPerLv: number;
  ad: number;
  adPerLv: number;
  as: number;
  asPerLvPct: number; // e.g. 0.033 = 3.3% per level
  armor: number;
  armorPerLv: number;
  mr: number;
  mrPerLv: number;
}

export const CHAMPIONS: Record<ChampionId, ChampionStatsDef> = {
  vayne: {
    id: 'vayne',
    name: '薇恩',
    title: '暗夜猎手',
    range: 550,
    radius: 22,
    ms: 330,
    hp: 550,
    hpPerLv: 103,
    mp: 232,
    mpPerLv: 35,
    hpRegen: 3.5,
    hpRegenPerLv: 0.55,
    mpRegen: 7.0,
    mpRegenPerLv: 0.4,
    ad: 60,
    adPerLv: 2.35,
    as: 0.658,
    asPerLvPct: 0.033,
    armor: 23,
    armorPerLv: 4.6,
    mr: 30,
    mrPerLv: 1.3,
  },
  malphite: {
    id: 'malphite',
    name: '石头人',
    title: '熔岩巨兽',
    range: 125,
    radius: 28,
    ms: 335,
    hp: 644,
    hpPerLv: 104,
    mp: 280,
    mpPerLv: 40,
    hpRegen: 7.0,
    hpRegenPerLv: 0.55,
    mpRegen: 7.3,
    mpRegenPerLv: 0.55,
    ad: 62,
    adPerLv: 4.0,
    as: 0.736,
    asPerLvPct: 0.034,
    armor: 37,
    armorPerLv: 4.95,
    mr: 28,
    mrPerLv: 2.05,
  },
  vi: {
    id: 'vi',
    name: '蔚',
    title: '皮城执法官',
    range: 125,
    radius: 24,
    ms: 340,
    hp: 655,
    hpPerLv: 99,
    mp: 295,
    mpPerLv: 65,
    hpRegen: 10.0,
    hpRegenPerLv: 1.0,
    mpRegen: 8.0,
    mpRegenPerLv: 0.65,
    ad: 63,
    adPerLv: 3.0,
    as: 0.644,
    asPerLvPct: 0.02,
    armor: 30,
    armorPerLv: 4.7,
    mr: 32,
    mrPerLv: 2.05,
  },
};

// XP required to advance FROM level (index) TO level+1. Start at Level 3.
export const XP_TO_NEXT: Record<number, number> = {
  3: 480,
  4: 580,
  5: 680,
  6: 780,
  7: 880,
  8: 980,
  9: 1080,
  10: 1180,
  11: 1280,
  12: 1380,
  13: 1480,
  14: 1580,
  15: 1680,
  16: 1780,
  17: 1880,
  18: 0,
};

// League-inspired skill tables, tuned to this bridge scale.
export const VAYNE_Q = {
  mana: 30,
  cd: [6, 5, 4, 3, 2],
  bonusAdRatio: [0.75, 0.85, 0.95, 1.05, 1.15],
  dashDist: 180, // Compact bridge: short tactical roll, not a long gap closer.
  dashSpeed: 720,
  empowerDuration: 3.0,
  invisDuration: 1.0,
};

export const VAYNE_W = {
  maxHpRatio: [0.06, 0.07, 0.08, 0.09, 0.10],
  minDmg: [50, 65, 80, 95, 110],
  minionCap: 200,
};

export const VAYNE_E = {
  mana: 90,
  cd: [20, 18, 16, 14, 12],
  range: 550,
  baseDmg: [50, 85, 120, 155, 190],
  bonusAdRatio: 0.5,
  wallBonusMult: 1.5, // +150% bonus damage on wall slam
  knockbackDist: 475,
  stunDuration: 1.5,
  missileSpeed: 2000,
};

export const VAYNE_R = {
  mana: 80,
  cd: [100, 85, 70],
  duration: [8, 10, 12],
  bonusAd: [25, 40, 55],
  qCdReduction: [0.3, 0.4, 0.5],
  takedownExtend: 4.0,
  takedownWindow: 3.0,
};

export const MALPHITE_P = {
  shieldMaxHpRatio: 0.10,
  getRechargeTime(level: number): number {
    if (level >= 13) return 6;
    if (level >= 7) return 7;
    return 8;
  },
};

export const MALPHITE_Q = {
  mana: [70, 75, 80, 85, 90],
  cd: 8,
  range: 625,
  dmg: [70, 120, 170, 220, 270],
  slowPct: [0.15, 0.20, 0.25, 0.30, 0.35],
  duration: 3.0,
  missileSpeed: 1150,
};

export const MALPHITE_W = {
  passiveArmorPct: [0.10, 0.15, 0.20, 0.25, 0.30],
  mana: [30, 35, 40, 45, 50],
  cd: [10, 9.5, 9, 8.5, 8],
  duration: 5.0,
  bonusRange: 50,
  firstHitBase: [30, 45, 60, 75, 90],
  firstHitArmorRatio: 0.15,
  coneBase: [15, 25, 35, 45, 55],
  coneArmorRatio: 0.15,
  coneLength: 270,
  coneHalfAngle: Math.PI / 3.5, // ~51 deg half angle
};

export const MALPHITE_E = {
  mana: [50, 55, 60, 65, 70],
  cd: 7,
  radius: 400,
  dmg: [70, 110, 150, 190, 230],
  armorRatio: 0.40,
  asSlowPct: [0.30, 0.35, 0.40, 0.45, 0.50],
  duration: 3.0,
};

export const MALPHITE_R = {
  mana: 100,
  cd: [130, 105, 80],
  range: 1000,
  radius: 325,
  dmg: [200, 300, 400],
  knockupDuration: 1.5,
  dashSpeed: 1650,
};

export const VI_P = {
  shieldMaxHpRatio: 0.12,
  duration: 3.0,
  getCd(level: number): number {
    // Scales linearly from 14s at Lv1 to 8s at Lv18
    const t = Math.max(0, Math.min(1, (level - 1) / 17));
    return 14 - 6 * t;
  },
};

export const VI_Q = {
  mana: [50, 60, 70, 80, 90],
  cd: [12, 10.5, 9, 7.5, 6],
  maxChargeTime: 4.0,
  maxPowerTime: 1.25,
  minDist: 250,
  maxDist: 725,
  selfSlowPct: 0.15,
  minBaseDmg: [45, 70, 95, 120, 145],
  maxBaseDmg: [90, 140, 190, 240, 290],
  minBonusAdRatio: 0.80,
  maxBonusAdRatio: 1.60,
  dashSpeed: 1400,
  stunDuration: 0.75,
  knockbackDist: 90,
};

export const VI_W = {
  maxHpRatio: [0.04, 0.055, 0.07, 0.085, 0.10],
  bonusAdPer1Pct: 35, // +1% per 35 bonus AD
  armorShredPct: 0.20,
  shredDuration: 4.0,
  asBonusPct: [0.30, 0.375, 0.45, 0.525, 0.60],
  asDuration: 4.0,
  passiveCdRefund: 4.0,
  stackDuration: 4.0,
};

export const VI_E = {
  mana: [26, 32, 38, 44, 50],
  rechargeCd: [12, 10.5, 9, 7.5, 6],
  maxCharges: 2,
  castDelay: 1.0,
  empowerDuration: 6.0,
  bonusRange: 50,
  bonusDmg: [0, 15, 30, 45, 60],
  totalAdRatio: 0.20,
  coneLength: 600,
  coneHalfAngle: (45 * Math.PI) / 180 / 2, // 45° total cone
};

export const VI_R = {
  mana: [100, 125, 150],
  cd: [140, 115, 90],
  range: 800,
  dmg: [150, 275, 400],
  bonusAdRatio: 0.90,
  knockupDuration: 1.3,
  chaseSpeed: 1100,
  pathKnockAsideDmgRatio: 0.75,
  pathKnockAsideDuration: 0.5,
  pathHitRadius: 115,
};

export function canLevelUpSkill(
  level: number,
  ranks: { Q: number; W: number; E: number; R: number },
  skillPoints: number,
  skill: 'Q' | 'W' | 'E' | 'R'
): boolean {
  if (skillPoints <= 0) return false;
  if (skill === 'R') {
    const maxR = level >= 16 ? 3 : level >= 11 ? 2 : level >= 6 ? 1 : 0;
    return ranks.R < maxR;
  }
  const cur = ranks[skill];
  if (cur >= 5) return false;
  // Standard LOL max rank gate per level: ceil(level / 2), capped at 5
  const maxByLv = Math.min(5, Math.ceil(level / 2));
  return cur < maxByLv;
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

export function getSkillGeometry(champion: ChampionId, skill: 'Q' | 'W' | 'E' | 'R'): SkillGeometry | undefined {
  if (champion === 'vayne') {
    if (skill === 'Q') return { kind: 'dash', range: VAYNE_Q.dashDist };
    if (skill === 'E') return { kind: 'target', range: VAYNE_E.range };
  } else if (champion === 'malphite') {
    if (skill === 'Q') return { kind: 'target', range: MALPHITE_Q.range };
    if (skill === 'W') return { kind: 'empower', range: MALPHITE_W.coneLength, halfAngle: MALPHITE_W.coneHalfAngle, bonusRange: MALPHITE_W.bonusRange };
    if (skill === 'E') return { kind: 'area', range: MALPHITE_E.radius };
    if (skill === 'R') return { kind: 'ground', range: MALPHITE_R.range, radius: MALPHITE_R.radius };
  } else {
    if (skill === 'Q') return { kind: 'dash', range: VI_Q.maxDist, minRange: VI_Q.minDist, corridorRadius: 14 };
    if (skill === 'E') return { kind: 'empower', range: VI_E.coneLength, halfAngle: VI_E.coneHalfAngle, bonusRange: VI_E.bonusRange };
    if (skill === 'R') return { kind: 'target', range: VI_R.range, corridorRadius: VI_R.pathHitRadius };
  }
}
