import type {MapConfig} from './protocol';

export function minimapLayout(map:Pick<MapConfig,'worldW'|'worldH'>,viewW:number,viewH:number){
  const w=Math.min(260,Math.max(180,Math.floor(viewW*.21)));
  const h=Math.floor(w*map.worldH/map.worldW);
  return {x:viewW-w-14,y:viewH-h-14,w,h,sx:w/map.worldW,sy:h/map.worldH};
}

export function minimapViewport(l:{w:number;h:number;sx:number;sy:number},x:number,y:number,w:number,h:number){
  const clamp=(n:number,max:number)=>Math.max(0,Math.min(max,n));
  const left=clamp(x*l.sx,l.w),top=clamp(y*l.sy,l.h);
  return {x:left,y:top,w:clamp((x+w)*l.sx,l.w)-left,h:clamp((y+h)*l.sy,l.h)-top};
}

export function minimapPoint(r:{x:number;y:number;w:number;h:number},x:number,y:number,dragging=false){
  if(r.w<=0||r.h<=0||!dragging&&(x<r.x||x>r.x+r.w||y<r.y||y>r.y+r.h))return null;
  const clamp=(n:number)=>Math.max(0,Math.min(1,n));
  return {x:clamp((x-r.x)/r.w),y:clamp((y-r.y)/r.h)};
}
