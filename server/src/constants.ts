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

/** Fixed faction palette. Hero sprites and authored skill art do not use a player-selected tint. */
const RED_TEAM_COLOR:ThemeColorDef={id:'crimson',name:'红方',hex:'#ef4444',light:'#fca5a5',dark:'#991b1b'};
const BLUE_TEAM_COLOR:ThemeColorDef={id:'azure',name:'蓝方',hex:'#3b82f6',light:'#93c5fd',dark:'#1e40af'};
// Retained in welcome packets for compatibility with older clients.
export const THEME_COLORS:ThemeColorDef[]=[RED_TEAM_COLOR,BLUE_TEAM_COLOR];
export function teamThemeColor(team:'blue'|'red'):ThemeColorDef{return team==='blue'?BLUE_TEAM_COLOR:RED_TEAM_COLOR;}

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
