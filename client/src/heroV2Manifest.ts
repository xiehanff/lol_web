import type {ChampionId} from './protocol';
import type {HeroPose} from './heroArt';
import type {ArtDirection} from './heroArtFrames';
export const HERO_V2_ATLAS_DENSITY=2;
export function heroV2NativeCell(m:Pick<HeroV2Manifest,'cellSize'>):number{return (m.cellSize??64)*HERO_V2_ATLAS_DENSITY;}
export interface HeroV2Manifest {
  id:ChampionId;
  columns:number;
  cellSize?:64|80|96;
  /** Visual size correction independent of collision radius and skill geometry. */
  displayScale?:number;
  revision:string;
  poses:Partial<Record<HeroPose,number>>;
  empoweredPoses?:Partial<Record<HeroPose,number>>;
  bladeGlowPoses?:Partial<Record<HeroPose,number>>;
}
/** Validate atlas coordinates independently of the browser. */
export function validHeroV2Manifest(m:HeroV2Manifest):boolean{
  if(!m||!m.id||!m.revision||!Number.isInteger(m.columns)||m.columns<12||m.columns>40)return false;
  if(m.cellSize!==undefined&&![64,80,96].includes(m.cellSize))return false;
  if(m.displayScale!==undefined&&(!Number.isFinite(m.displayScale)||m.displayScale<.75||m.displayScale>1.5))return false;
  const required:HeroPose[]=['idle','walk1','walk2','walk3','walk4','attack','windup','recover','castQ','castW','castE','castR'];
  if(required.some(p=>m.poses[p]===undefined))return false;
  const walk=['walk1','walk2','walk3','walk4'] as const;
  if(new Set(walk.map(p=>m.poses[p])).size!==4)return false;
  return [m.poses,m.empoweredPoses??{},m.bladeGlowPoses??{}].every(x=>Object.values(x).every(i=>Number.isInteger(i)&&i>=0&&i<m.columns));
}
/** 64px-equivalent world sprite scale; expanded transparent cells do not
 * shrink the character. A manifest correction affects all of its poses. */
export function heroV2SpriteSize(m:HeroV2Manifest,scale:number):number{
  return Math.round(36*scale*(m.cellSize??64)/64*(m.displayScale??1));
}
export function heroV2Column(m:HeroV2Manifest,pose:HeroPose,empowered=false,bladeGlow=0,direction?:ArtDirection):number{
  // The authored vertical Q cell points sideways. Use the verified forward
  // double-gun firing stance for this direction in game and the art lab.
  const special=bladeGlow?m.bladeGlowPoses?.[pose]:undefined;
  const active=empowered?m.empoweredPoses?.[pose]:undefined;
  const alias:Partial<Record<HeroPose,HeroPose>>={breathe:'idle',charge:'windup',dashQ:'castQ',dashR:'castR',stagger:'windup',death:'idle',castWThrust:'castW',roll1:'dashQ',roll2:'dashQ',spin1:'castE',spin2:'castE',spin3:'castE',spin4:'castE'};
  return special??active??m.poses[pose]??(pose.startsWith('demon')?m.poses.demonIdle:undefined)??m.poses[alias[pose]??'idle']??m.poses.idle??0;
}
