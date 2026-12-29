import type {ChampionId} from './protocol';
import type {HeroPose} from './heroArt';

export type ArtVersion='v1'|'v2';
export type ArtDirection='down'|'right'|'up'|'left';
export const ART_DIRECTIONS=['down','right','up','left'] as const;
const V2_HEROES=new Set<ChampionId>(['vi']);
export function registerHeroV2(id:ChampionId):void{V2_HEROES.add(id);}
export function heroArtVersion(id:ChampionId):ArtVersion{return V2_HEROES.has(id)?'v2':'v1';}
export function directionOf(angle:number):ArtDirection{
  if(!Number.isFinite(angle))return 'down';
  if(Math.abs(Math.cos(angle))>=Math.abs(Math.sin(angle)))return Math.cos(angle)<0?'left':'right';
  return Math.sin(angle)<0?'up':'down';
}
/** Columns of the actual generated atlas. Transitional frames reuse the
 * matching authored key pose with small, grounded pixel transforms. */
export function viFrameColumn(pose:HeroPose):number{
  switch(pose){
    case 'walk1':return 8; // first contact
    case 'walk2':return 9; // opposing knee passing
    case 'walk3':return 10; // opposite contact
    case 'walk4':return 11; // second passing
    case 'attack':case 'castW':case 'castWThrust':return 3;
    case 'charge':case 'windup':case 'stagger':return 4;
    case 'dashQ':case 'castQ':return 5;
    case 'castE':return 6;
    case 'dashR':case 'castR':return 7;
    default:return 0;
  }
}
