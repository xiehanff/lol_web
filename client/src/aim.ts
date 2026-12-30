import {PROJECTILE_HEIGHT} from '../../server/src/projectilePlane';
import type { MapConfig, SnapshotPlayer, SnapshotStructure, SkillGeometry, SnapshotMinion } from './protocol';

export type AimPoint = { x: number; y: number };
/** A screen-plane cursor is projected onto the fixed ground collision plane.
 * Continuous across sprites and empty space; never select or snap a target. */
export function projectBodyAim(point:AimPoint):AimPoint{return {x:point.x,y:point.y+PROJECTILE_HEIGHT};}

export type HoveredAimTarget={id:string;kind:'player'|'minion'|'structure'};
export type BodyAimContext={
  me:Pick<SnapshotPlayer,'x'|'y'|'facing'|'team'>;
  hover:HoveredAimTarget|null;
  snapshot:{players:readonly SnapshotPlayer[];minions:readonly SnapshotMinion[]}|undefined;
  interp:ReadonlyMap<string,AimPoint>;
};
/** A directly hovered, visible target can be selectable below the body plane.
 * Correct only a ray that would miss its existing collision corridor; never
 * send a target id, track the target, or change collision radius. */
export function projectHoveredBodyAim(
  point:AimPoint,g:SkillGeometry|undefined,context?:BodyAimContext,
):AimPoint{
  const projected=projectBodyAim(point);
  if(!context)return projected;
  const {me,hover,snapshot,interp}=context;
  if(g?.kind!=='line'||!g.corridorRadius||
    !hover||hover.kind==='structure'||!snapshot)return projected;
  const target=hover.kind==='player'?snapshot.players.find(p=>p.id===hover.id):snapshot.minions.find(p=>p.id===hover.id);
  if(!target||target.team===me.team||target.hp<=0||'alive' in target&&(!target.alive||target.untargetable||target.invisible))return projected;
  const targetPoint=interp.get(target.id)??target,dx=targetPoint.x-me.x,dy=targetPoint.y-me.y;
  const d=Math.hypot(dx,dy),r=target.radius+g.corridorRadius;
  if(d<=r||d>g.range+r)return projected;
  const aim=direction(me,projected,me.facing);
  if(aim.distance<=.01)return projected;
  const hit=rayCircle(me.x,me.y,aim.dx,aim.dy,targetPoint.x,targetPoint.y,r);
  if(hit!==null&&hit<=g.range)return projected;
  // Keep a small interior tolerance for rendered/authoritative rounding.
  // Close to maximum range, cap the tolerance to retain legal edge hits.
  const inner=r-Math.min(2,Math.max(0,r-Math.max(0,d-g.range)-.1));
  const tangent=Math.sqrt(Math.max(0,d*d-inner*inner));
  const maxAngle=tangent<=g.range?Math.asin(Math.min(1,inner/d)):
    Math.acos(Math.max(-1,Math.min(1,(d*d+g.range*g.range-inner*inner)/(2*d*g.range))));
  const center=Math.atan2(dy,dx),raw=Math.atan2(aim.dy,aim.dx),delta=Math.atan2(Math.sin(raw-center),Math.cos(raw-center));
  const angle=center+Math.max(-maxAngle,Math.min(maxAngle,delta));
  return {x:me.x+Math.cos(angle)*aim.distance,y:me.y+Math.sin(angle)*aim.distance};
}
export function projectSkillBodyAim(
  me:Pick<SnapshotPlayer,'x'|'y'|'facing'|'team'|'championId'>,skill:string|null,
  point:AimPoint,g:SkillGeometry|undefined,hover:HoveredAimTarget|null,
  snapshot:BodyAimContext['snapshot'],interp:ReadonlyMap<string,AimPoint>,
):AimPoint{
  return me.championId==='akali'&&skill==='E'?
    projectHoveredBodyAim(point,g,{me,hover,snapshot,interp}):projectBodyAim(point);
}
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
