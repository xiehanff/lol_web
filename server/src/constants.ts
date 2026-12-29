import worldBalance from './config/champions.json' with {type:'json'};
export const TICK_RATE = 30;
export const DT = 1 / TICK_RATE;

const layout=worldBalance.world.layout;
export const WORLD_W = layout.width;
export const WORLD_H = 1160;
export const BRIDGE_TOP = 180;
export const BRIDGE_BOTTOM = WORLD_H - 180;
export const BRIDGE_LEFT = 50;
export const BRIDGE_RIGHT = WORLD_W - 50;
export const LANE_Y = WORLD_H / 2;

export const BLUE_FOUNTAIN = { x1: 60, y1: LANE_Y-140, x2: 280, y2: LANE_Y+140, spawnX: 170, spawnY: LANE_Y };
export const RED_FOUNTAIN = { x1: WORLD_W-280, y1: LANE_Y-140, x2: WORLD_W-60, y2: LANE_Y+140, spawnX: WORLD_W-170, spawnY: LANE_Y };
export const MINION_SPAWN_X = 600;

// Classic ARAM: two lane towers and two nexus towers for each team.
const TURRET={kind:'turret' as const,radius:38,hp:2400,armor:40,mr:40,range:worldBalance.world.turretCombat.range,ad:165,as:.83};
export const STRUCTURE_CONFIGS = (['blue','red'] as const).flatMap(team=>{
  const x=(blueX:number)=>team==='blue'?blueX:WORLD_W-blueX;
  const outer=team+'_turret',inner=team+'_inner_turret',inhibitor=team+'_inhibitor',upper=team+'_nexus_turret_top',lower=team+'_nexus_turret_bottom';
  return [
    {...TURRET,id:outer,team,x:x(layout.outerTurretX),y:LANE_Y,protectedBy:[] as string[]},
    {...TURRET,id:inner,team,x:x(layout.innerTurretX),y:LANE_Y,protectedBy:[outer]},
    {id:inhibitor,team,kind:'inhibitor' as const,x:x(layout.inhibitorX),y:LANE_Y,radius:layout.inhibitorRadius,hp:layout.inhibitorHp,armor:layout.inhibitorArmor,mr:layout.inhibitorMr,range:0,ad:0,as:0,protectedBy:[inner]},
    {...TURRET,id:upper,team,x:x(730),y:LANE_Y-142,protectedBy:[inhibitor]},
    {...TURRET,id:lower,team,x:x(730),y:LANE_Y+142,protectedBy:[inhibitor]},
    {id:team+'_nexus',team,kind:'nexus' as const,x:x(460),y:LANE_Y,radius:52,hp:3200,armor:20,mr:20,range:0,ad:0,as:0,protectedBy:[upper,lower]},
  ];
});

export const BUSHES = [
  {id:'bush_blue_top',x:2620,y:BRIDGE_TOP+4,w:340,h:140},
  {id:'bush_red_top',x:WORLD_W-2960,y:BRIDGE_TOP+4,w:340,h:140},
  {id:'bush_blue_bottom',x:2310,y:BRIDGE_BOTTOM-144,w:280,h:140},
  {id:'bush_red_bottom',x:WORLD_W-2590,y:BRIDGE_BOTTOM-144,w:280,h:140},
  {id:'bush_blue_mid_top',x:3190,y:BRIDGE_TOP+4,w:220,h:140},
  {id:'bush_red_mid_top',x:WORLD_W-3410,y:BRIDGE_TOP+4,w:220,h:140},
  {id:'bush_blue_mid_bottom',x:2950,y:BRIDGE_BOTTOM-144,w:280,h:140},
  {id:'bush_red_mid_bottom',x:WORLD_W-3230,y:BRIDGE_BOTTOM-144,w:280,h:140},
];

export const RELIC_CONFIGS = [
  {id:'relic_blue_home',x:1680,y:LANE_Y+245},
  {id:'relic_blue',x:2860,y:LANE_Y+245},
  {id:'relic_red',x:WORLD_W-2860,y:LANE_Y+245},
  {id:'relic_red_home',x:WORLD_W-1680,y:LANE_Y+245},
];

export const RELIC_INITIAL_SPAWN = 20;
export const RELIC_RESPAWN = worldBalance.world.relic.respawnSeconds;
export const RELIC_HEAL_DELAY = 2.5;
export const RELIC_HEAL_RADIUS = 220;
export const RELIC_PICKUP_RADIUS = 52;

export const MINION_WAVE_INTERVAL = worldBalance.world.minionWaveIntervalSeconds;
export const MINION_FIRST_WAVE = 4;

export interface ThemeColorDef {
  id: string;
  name: string;
  hex: string;
  light: string;
  dark: string;
}

export const THEME_COLORS: ThemeColorDef[] = [
  { id: 'crimson', name: '绯红', hex: '#ef4444', light: '#fca5a5', dark: '#991b1b' },
  { id: 'azure', name: '蔚蓝', hex: '#3b82f6', light: '#93c5fd', dark: '#1e40af' },
  { id: 'emerald', name: '翡翠', hex: '#10b981', light: '#6ee7b7', dark: '#065f46' },
  { id: 'amber', name: '琥珀', hex: '#f59e0b', light: '#fcd34d', dark: '#92400e' },
  { id: 'violet', name: '星紫', hex: '#a855f7', light: '#d8b4fe', dark: '#6b21a8' },
  { id: 'cyan', name: '霜青', hex: '#06b6d4', light: '#67e8f9', dark: '#155e75' },
  { id: 'rose', name: '樱粉', hex: '#f43f5e', light: '#fda4af', dark: '#9f1239' },
  { id: 'lime', name: '青柠', hex: '#84cc16', light: '#bef264', dark: '#3f6212' },
  { id: 'orange', name: '烈橙', hex: '#f97316', light: '#fdba74', dark: '#9a3412' },
  { id: 'indigo', name: '靛蓝', hex: '#6366f1', light: '#a5b4fc', dark: '#3730a3' },
  { id: 'teal', name: '碧玉', hex: '#14b8a6', light: '#5eead4', dark: '#115e59' },
  { id: 'gold', name: '流金', hex: '#eab308', light: '#fef08a', dark: '#854d0e' },
  { id: 'magenta', name: '品红', hex: '#d946ef', light: '#f0abfc', dark: '#86198f' },
  { id: 'sky', name: '天青', hex: '#0ea5e9', light: '#7dd3fc', dark: '#075985' },
  { id: 'coral', name: '珊瑚', hex: '#fb7185', light: '#fecdd3', dark: '#be123c' },
  { id: 'silver', name: '秘银', hex: '#cbd5e1', light: '#f8fafc', dark: '#475569' },
];

function hslToHex(h: number, s: number, l: number): string {
  const c = (1 - Math.abs(2 * l - 1)) * s;
  const hp = h / 60;
  const x = c * (1 - Math.abs((hp % 2) - 1));
  let r = 0;
  let g = 0;
  let b = 0;
  if (hp >= 0 && hp < 1) [r, g, b] = [c, x, 0];
  else if (hp >= 1 && hp < 2) [r, g, b] = [x, c, 0];
  else if (hp >= 2 && hp < 3) [r, g, b] = [0, c, x];
  else if (hp >= 3 && hp < 4) [r, g, b] = [0, x, c];
  else if (hp >= 4 && hp < 5) [r, g, b] = [x, 0, c];
  else [r, g, b] = [c, 0, x];
  const m = l - c / 2;
  const toHex = (v: number) =>
    Math.round(Math.max(0, Math.min(1, v + m)) * 255)
      .toString(16)
      .padStart(2, '0');
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
}

export function generateFallbackColor(index: number): ThemeColorDef {
  const hue = (index * 137.508) % 360;
  return {
    id: `custom_${index}`,
    name: `幻彩${index}`,
    hex: hslToHex(hue, 0.78, 0.56),
    light: hslToHex(hue, 0.85, 0.76),
    dark: hslToHex(hue, 0.72, 0.34),
  };
}

export function getMapConfig() {
  return {
    worldW: WORLD_W,
    worldH: WORLD_H,
    bridgeTop: BRIDGE_TOP,
    bridgeBottom: BRIDGE_BOTTOM,
    bridgeLeft: BRIDGE_LEFT,
    bridgeRight: BRIDGE_RIGHT,
    blueFountain: BLUE_FOUNTAIN,
    redFountain: RED_FOUNTAIN,
    bushes: BUSHES,
    relics: RELIC_CONFIGS,
    structures: STRUCTURE_CONFIGS.map((s) => ({
      id: s.id,
      team: s.team,
      kind: s.kind,
      x: s.x,
      y: s.y,
      radius: s.radius,
    })),
  };
}
