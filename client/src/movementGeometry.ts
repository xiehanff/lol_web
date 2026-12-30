import type {MapConfig,SnapshotStructure} from './protocol';
export type Point={x:number;y:number};
export const clamp=(v:number,min:number,max:number)=>Math.max(min,Math.min(max,v));
export function clampWalkPoint(point:Point,map:MapConfig,radius:number):Point{
  return {x:clamp(point.x,map.bridgeLeft+radius,map.bridgeRight-radius),y:clamp(point.y,map.bridgeTop+radius,map.bridgeBottom-radius)};
}
function segmentDistance(a:Point,b:Point,p:Point):number{
  const dx=b.x-a.x,dy=b.y-a.y,denom=dx*dx+dy*dy;
  const t=denom?clamp(((p.x-a.x)*dx+(p.y-a.y)*dy)/denom,0,1):0;
  return Math.hypot(a.x+dx*t-p.x,a.y+dy*t-p.y);
}
export function clearPath(a:Point,b:Point,structures:SnapshotStructure[],radius:number):boolean{
  return !structures.some(s=>s.alive&&segmentDistance(a,b,s)<s.radius+radius-.01);
}
