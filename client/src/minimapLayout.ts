import type {MapConfig} from './protocol';

export function minimapLayout(map:Pick<MapConfig,'worldW'|'worldH'>,viewW:number,viewH:number){
  const w=Math.min(260,Math.max(180,Math.floor(viewW*.21)));
  const h=Math.floor(w*map.worldH/map.worldW);
  return {x:viewW-w-14,y:viewH-h-14,w,h,sx:w/map.worldW,sy:h/map.worldH};
}
