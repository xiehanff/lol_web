import {freeMuzzle} from '../../server/src/projectilePlane';
import {directionOf,type ArtDirection} from './heroArtFrames.ts';
import {heroV2SpriteSize} from './heroV2Manifest.ts';
import missfortune from './heroV2Manifests/missfortune.json' with {type:'json'};

type GunPair=readonly [readonly [number,number],readonly [number,number]];
type RapidFireHero='lucian'|'missfortune';
// Measured from each independent R-pose atlas cell, scaled to a 320px
// inspection grid. Left/right are not mirrored copies. The world pivot is
// the same .91 sprite-height +4px used by renderActors.
const tips:Record<ArtDirection,GunPair>={
 down:[[131,166],[192,166]],right:[[279,144],[278,171]],up:[[144,8],[167,8]],left:[[42,145],[43,177]],
};
const SIZE=heroV2SpriteSize(missfortune as Parameters<typeof heroV2SpriteSize>[0],2.55);
export function rapidFireMuzzle(hero:RapidFireHero,angle:number,hand:number){
 if(hero==='lucian')return freeMuzzle('lucian_r',angle,hand)!;
 const [x,y]=tips[directionOf(angle)][hand%2===1?1:0],size=SIZE;
 return {x:(x/320-.5)*size,y:(y/320-.91)*size+4};
}
export const RAPID_FIRE_TARGET_HEIGHT=40;

export function missFortuneMuzzle(visual:string|undefined,angle:number){
  const tips=visual==='missfortune_q'?{down:[117,147],right:[299,141],up:[183,7],left:[18,145]}:
    {down:[139,150],right:[258,152],up:[161,36],left:[58,145]};
  const [x,y]=tips[directionOf(angle)];
  return {x:(x/320-.5)*SIZE,y:(y/320-.91)*SIZE+4};
}
