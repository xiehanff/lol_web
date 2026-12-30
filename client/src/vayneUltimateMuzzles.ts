import type {ArtDirection} from './heroArtFrames';

type Pixel=readonly [number,number];
// Independent measurement on the new same-model 320 inspection grid.
export const VAYNE_R_MUZZLES:Readonly<Record<'vayne_r_aa'|'vayne_r_e',Readonly<Record<ArtDirection,Pixel>>>>={
  vayne_r_aa:{down:[167,222],right:[279,159],up:[162,62],left:[40,159]},
  vayne_r_e:{down:[160,243],right:[279,181],up:[151,57],left:[37,180]}
};
export const VAYNE_NORMAL_MUZZLES:Readonly<Record<'vayne_aa'|'vayne_e',Readonly<Record<ArtDirection,Pixel>>>>={
  vayne_aa:{down:[162,189],right:[258,142],up:[161,38],left:[62,144]},
  vayne_e:{down:[160,211],right:[257,162],up:[159,50],left:[62,163]}
};
export function vayneUltimateMuzzle(visual:string|undefined,direction:ArtDirection):{x:number;y:number}|undefined{
  const all={...VAYNE_NORMAL_MUZZLES,...VAYNE_R_MUZZLES};
  const pose=all[visual as keyof typeof all];if(!pose)return;
  const [px,py]=pose[direction];
  const size=Math.round(36*2.55),cell=320;
  return {x:(px/cell-.5)*size,y:(py/cell-.91)*size+4};
}
