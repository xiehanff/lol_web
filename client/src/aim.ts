import type { MapConfig, SnapshotPlayer, SnapshotStructure, SkillGeometry } from './protocol';

export type AimPoint = { x: number; y: number };
export function direction(origin: AimPoint, target: AimPoint, facing: number) {
  const dx=target.x-origin.x,dy=target.y-origin.y,d=Math.hypot(dx,dy);
  return d < 0.01 ? { dx:Math.cos(facing),dy:Math.sin(facing),distance:0 } : {dx:dx/d,dy:dy/d,distance:d};
}
// Same world-space circle geometry as server. Client previews never change gameplay.
export function rayCircle(x:number,y:number,dx:number,dy:number,cx:number,cy:number,r:number):number|null {
  const ox=cx-x,oy=cy-y,projection=ox*dx+oy*dy,c=ox*ox+oy*oy-r*r;
  if(c<=0)return projection>0?0:null;
  if(projection<0)return null;
  const discriminant=projection*projection-c;
  return discriminant<0?null:projection-Math.sqrt(discriminant);
}
export function lineBridgeDistance(map:Pick<MapConfig,'bridgeLeft'|'bridgeRight'|'bridgeTop'|'bridgeBottom'>,x:number,y:number,dx:number,dy:number,range:number,margin=0):number{
  let distance=range;
  if(dx>1e-9)distance=Math.min(distance,(map.bridgeRight-margin-x)/dx);
  if(dx< -1e-9)distance=Math.min(distance,(map.bridgeLeft+margin-x)/dx);
  if(dy>1e-9)distance=Math.min(distance,(map.bridgeBottom-margin-y)/dy);
  if(dy< -1e-9)distance=Math.min(distance,(map.bridgeTop+margin-y)/dy);
  return Math.max(0,distance);
}
export function terrainDistance(map:MapConfig,structures:SnapshotStructure[],p:Pick<SnapshotPlayer,'x'|'y'|'radius'>,dx:number,dy:number,length:number):number {
  const {x,y,radius:r}=p;let end=length;
  if(dx>0)end=Math.min(end,(map.bridgeRight-r-x)/dx);
  if(dx<0)end=Math.min(end,(map.bridgeLeft+r-x)/dx);
  if(dy>0)end=Math.min(end,(map.bridgeBottom-r-y)/dy);
  if(dy<0)end=Math.min(end,(map.bridgeTop+r-y)/dy);
  for(const s of structures){if(!s.alive)continue;const hit=rayCircle(x,y,dx,dy,s.x,s.y,r+s.radius);if(hit!==null)end=Math.min(end,hit);}
  return Math.max(0,end);
}
export function groundSpellPoint(map:MapConfig,p:SnapshotPlayer,aim:AimPoint,range:number,margin=0):AimPoint{
  const d=direction(p,aim,p.facing),length=Math.min(d.distance,range);
  return{x:Math.max(map.bridgeLeft+margin,Math.min(map.bridgeRight-margin,p.x+d.dx*length)),y:Math.max(map.bridgeTop+margin,Math.min(map.bridgeBottom-margin,p.y+d.dy*length))};
}
export function groundLanding(map:MapConfig,structures:SnapshotStructure[],p:SnapshotPlayer,aim:AimPoint,geometry:SkillGeometry):AimPoint {
  const {dx,dy,distance}=direction(p,aim,p.facing),range=Math.min(distance,geometry.range);
  const limit=(v:number,min:number,max:number)=>Math.max(min,Math.min(max,v));
  let x=limit(p.x+dx*range,map.bridgeLeft+p.radius,map.bridgeRight-p.radius),y=limit(p.y+dy*range,map.bridgeTop+p.radius,map.bridgeBottom-p.radius);
  for(const s of structures){
    if(!s.alive)continue;const d=Math.hypot(x-s.x,y-s.y),r=p.radius+s.radius;
    if(d<r){if(d<0.001)x=s.x+r;else{x=s.x+(x-s.x)/d*r;y=s.y+(y-s.y)/d*r;}}
  }
  x=limit(x,map.bridgeLeft+p.radius,map.bridgeRight-p.radius);y=limit(y,map.bridgeTop+p.radius,map.bridgeBottom-p.radius);
  if(Math.hypot(x-p.x,y-p.y)>geometry.range&&range>0){const d=terrainDistance(map,structures,p,dx,dy,range);x=p.x+dx*d;y=p.y+dy*d;}
  return{x,y};
}
/** Mirror server clampAerialLanding: leap over intermediate structures and only
 * pull back locally when an obstacle at the landing spot pushes outside range. */
export function aerialLanding(map:MapConfig,structures:SnapshotStructure[],p:SnapshotPlayer,aim:AimPoint,geometry:SkillGeometry):AimPoint {
  const {dx,dy,distance}=direction(p,aim,p.facing),range=Math.min(distance,geometry.range);
  const limit=(v:number,min:number,max:number)=>Math.max(min,Math.min(max,v));
  const minX=map.bridgeLeft+p.radius,maxX=map.bridgeRight-p.radius,minY=map.bridgeTop+p.radius,maxY=map.bridgeBottom-p.radius;
  const rx=limit(p.x+dx*range,minX,maxX),ry=limit(p.y+dy*range,minY,maxY);
  let x=rx,y=ry;
  for(const s of structures){
    if(!s.alive)continue;const d=Math.hypot(x-s.x,y-s.y),r=p.radius+s.radius;
    if(d<r){if(d<0.001)x=s.x+r;else{x=s.x+(x-s.x)/d*r;y=s.y+(y-s.y)/d*r;}}
  }
  x=limit(x,minX,maxX);y=limit(y,minY,maxY);
  if(Math.hypot(x-p.x,y-p.y)<=geometry.range+1e-6)return{x,y};
  const vx=rx-p.x,vy=ry-p.y,segLen=Math.hypot(vx,vy);
  if(segLen<=.001)return{x:limit(p.x,minX,maxX),y:limit(p.y,minY,maxY)};
  const ux=vx/segLen,uy=vy/segLen;
  let len=Math.min(geometry.range,segLen);
  for(let pass=0;pass<structures.length+1;pass++){
    const qx=p.x+ux*len,qy=p.y+uy*len;
    let pulled=false;
    for(const s of structures){
      if(!s.alive)continue;
      const r=p.radius+s.radius;
      if(Math.hypot(qx-s.x,qy-s.y)>=r-1e-6)continue;
      const sx=s.x-p.x,sy=s.y-p.y,proj=sx*ux+sy*uy;
      const half=Math.sqrt(Math.max(0,r*r-(sx*sx+sy*sy-proj*proj)));
      const entry=Math.max(0,proj-half);
      if(entry<len){len=entry;pulled=true;}
    }
    if(!pulled)break;
  }
  return{x:limit(p.x+ux*len,minX,maxX),y:limit(p.y+uy*len,minY,maxY)};
}
