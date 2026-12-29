import RAPIER from '@dimforge/rapier2d-compat';
import {BRIDGE_BOTTOM,BRIDGE_LEFT,BRIDGE_RIGHT,BRIDGE_TOP,STRUCTURE_CONFIGS} from './constants.js';
import type {GameRoomContext,MinionEntity} from './types.js';

await RAPIER.init();

// All rooms use the same static arena. Collision queries filter destruction
// by the room's authoritative structure state; no body is simulated twice.
const world = new RAPIER.World({x:0,y:0});
const structureIds=new Map<number,string>();
const walls=new Set<number>();
const shapes=new Map<number,RAPIER.Ball>();
function ball(radius:number):RAPIER.Ball{
  let shape=shapes.get(radius);
  if(!shape){shape=new RAPIER.Ball(radius);shapes.set(radius,shape);}
  return shape;
}
for(const config of STRUCTURE_CONFIGS){
  const c=world.createCollider(RAPIER.ColliderDesc.ball(config.radius).setTranslation(config.x,config.y));
  structureIds.set(c.handle,config.id);
}
function wall(x:number,y:number,halfWidth:number,halfHeight:number){
  const c=world.createCollider(RAPIER.ColliderDesc.cuboid(halfWidth,halfHeight).setTranslation(x,y));
  walls.add(c.handle);
}
const midX=(BRIDGE_LEFT+BRIDGE_RIGHT)/2,midY=(BRIDGE_TOP+BRIDGE_BOTTOM)/2;
wall(midX,BRIDGE_TOP-100,(BRIDGE_RIGHT-BRIDGE_LEFT)/2+100,100);
wall(midX,BRIDGE_BOTTOM+100,(BRIDGE_RIGHT-BRIDGE_LEFT)/2+100,100);
wall(BRIDGE_LEFT-100,midY,100,(BRIDGE_BOTTOM-BRIDGE_TOP)/2+100);
wall(BRIDGE_RIGHT+100,midY,100,(BRIDGE_BOTTOM-BRIDGE_TOP)/2+100);
const probe=world.createCollider(RAPIER.ColliderDesc.ball(1).setSensor(true));
const controller=world.createCharacterController(.02);
controller.setSlideEnabled(true);
world.step(); // Populate the static broad-phase; world is not advanced per request.

function eligible(room:GameRoomContext,c:RAPIER.Collider,onlyStructures=false):boolean{
  if(walls.has(c.handle))return !onlyStructures;
  const id=structureIds.get(c.handle);
  return id!==undefined && room.structures.get(id)?.alive===true;
}

function cast(room:GameRoomContext,x:number,y:number,dx:number,dy:number,length:number,radius:number,onlyStructures=false,ignoreStructureId?:string){
  if(length<=0)return null;
  return world.castShape({x,y},0,{x:dx,y:dy},ball(radius),0,length,false,
    undefined,undefined,probe,undefined,c=>eligible(room,c,onlyStructures)&&(!ignoreStructureId||structureIds.get(c.handle)!==ignoreStructureId));
}

export function checkTerrainCollision(room:GameRoomContext,x:number,y:number,radius:number):boolean{
  return world.intersectionWithShape({x,y},0,ball(radius),undefined,undefined,probe,undefined,c=>eligible(room,c))!==null;
}

// Ground-casts and clicks can land inside an obstacle. Use engine contact
// normals for projection, while the rectangular map limits stay game rules.
export function clampToBridge(room:GameRoomContext,x:number,y:number,radius:number){
  const bounded=(v:number,lo:number,hi:number)=>Math.max(lo,Math.min(hi,v));
  const p={x:bounded(x,BRIDGE_LEFT+radius,BRIDGE_RIGHT-radius),y:bounded(y,BRIDGE_TOP+radius,BRIDGE_BOTTOM-radius)};
  for(const s of room.structures.values()){
    if(!s.alive)continue;
    const contact=ball(s.radius).contactShape({x:s.x,y:s.y},0,ball(radius),p,0,0);
    if(contact&&contact.distance<0){
      p.x-=contact.normal1.x*contact.distance;p.y-=contact.normal1.y*contact.distance;
    }
  }
  p.x=bounded(p.x,BRIDGE_LEFT+radius,BRIDGE_RIGHT-radius);
  p.y=bounded(p.y,BRIDGE_TOP+radius,BRIDGE_BOTTOM-radius);
  return p;
}

/** Resolve an aerial landing within cast range without stopping at intermediate
 * structures along the flight path. Projects into the bridge, pushes out of
 * overlapping structures, and if that exceeds range pulls back locally toward
 * the caster until clear of any structure at the landing point. */
export function clampAerialLanding(room:GameRoomContext,ox:number,oy:number,tx:number,ty:number,range:number,radius:number){
  const bounded=(v:number,lo:number,hi:number)=>Math.max(lo,Math.min(hi,v));
  const minX=BRIDGE_LEFT+radius,maxX=BRIDGE_RIGHT-radius,minY=BRIDGE_TOP+radius,maxY=BRIDGE_BOTTOM-radius;
  const dx=tx-ox,dy=ty-oy,dist=Math.hypot(dx,dy);
  const clampedDist=Math.min(range,dist);
  const rx=bounded(dist>.001?ox+dx/dist*clampedDist:ox,minX,maxX);
  const ry=bounded(dist>.001?oy+dy/dist*clampedDist:oy,minY,maxY);
  const projected=clampToBridge(room,rx,ry,radius);
  if(Math.hypot(projected.x-ox,projected.y-oy)<=range+1e-6)return projected;
  const vx=rx-ox,vy=ry-oy,segLen=Math.hypot(vx,vy);
  if(segLen<=.001)return {x:bounded(ox,minX,maxX),y:bounded(oy,minY,maxY)};
  const ux=vx/segLen,uy=vy/segLen;
  let len=Math.min(range,segLen);
  for(let pass=0;pass<room.structures.size+1;pass++){
    const qx=ox+ux*len,qy=oy+uy*len;
    let pulled=false;
    for(const s of room.structures.values()){
      if(!s.alive)continue;
      const r=s.radius+radius;
      if(Math.hypot(qx-s.x,qy-s.y)>=r-1e-6)continue;
      const sx=s.x-ox,sy=s.y-oy,proj=sx*ux+sy*uy;
      const half=Math.sqrt(Math.max(0,r*r-(sx*sx+sy*sy-proj*proj)));
      const entry=Math.max(0,proj-half);
      if(entry<len){len=entry;pulled=true;}
    }
    if(!pulled)break;
  }
  return {x:bounded(ox+ux*len,minX,maxX),y:bounded(oy+uy*len,minY,maxY)};
}

export function sweepTerrain(room:GameRoomContext,x:number,y:number,dx:number,dy:number,length:number,radius:number):number{
  // Rapier intentionally ignores a contact when moving away; an exact edge
  // touching outward must still be bounded by the playable rectangle.
  const xLimit=dx>1e-9?(BRIDGE_RIGHT-radius-x)/dx:dx< -1e-9?(BRIDGE_LEFT+radius-x)/dx:Infinity;
  const yLimit=dy>1e-9?(BRIDGE_BOTTOM-radius-y)/dy:dy< -1e-9?(BRIDGE_TOP+radius-y)/dy:Infinity;
  const bounded=Math.max(0,Math.min(length,xLimit,yLimit));
  const hit=cast(room,x,y,dx,dy,bounded,radius,true);
  return Math.max(0,Math.min(bounded,hit?.time_of_impact??bounded));
}

// Pairwise ray against an expanded circle is used for champion contact during
// Vi Q. Rapier computes the actual hit; game code still orders targets/damage.
export function rayCircle(x:number,y:number,dx:number,dy:number,cx:number,cy:number,radius:number):number|null{
  const shape=ball(radius),origin={x,y},center={x:cx,y:cy};
  if(shape.containsPoint(center,0,origin)){
    return (cx-x)*dx+(cy-y)*dy>0?0:null;
  }
  const distance=shape.castRay(new RAPIER.Ray(origin,{x:dx,y:dy}),center,0,10000,true);
  return distance>=0&&Number.isFinite(distance)?distance:null;
}

export function walkToward(room:GameRoomContext,x:number,y:number,tx:number,ty:number,radius:number,maxStep:number,approachStructureId?:string){
  let dx=tx-x,dy=ty-y;
  const distance=Math.hypot(dx,dy);
  if(distance<.001)return{x,y};
  dx/=distance;dy/=distance;
  // A controller slides along a surface but cannot choose a route around a
  // head-on obstacle. Keep this small steering policy above the physics layer.
  // Attack destinations are not detour obstacles; the controller below still keeps their solid hull.
  // A legal destination can be closer than the steering clearance. Only
  // detour when the actual solid hull blocks the path before the destination.
  // Otherwise the character controller may approach or leave the surface.
  const hit=cast(room,x,y,dx,dy,distance,radius,true,approachStructureId);
  const id=hit&&hit.time_of_impact<distance-.1&&structureIds.get(hit.collider.handle);
  const obstacle=id&&room.structures.get(id);
  if(obstacle){
    const ox=x-obstacle.x,oy=y-obstacle.y,d=Math.hypot(ox,oy);
    const clearance=obstacle.radius+radius+8;
    if(d>.001){
      const cross=ox*(ty-obstacle.y)-oy*(tx-obstacle.x);
      const side=Math.abs(cross)<.001?1:Math.sign(cross);
      const angle=Math.atan2(oy,ox)+side*(Math.acos(Math.min(1,clearance/Math.max(d,clearance)))+.22);
      const wx=obstacle.x+Math.cos(angle)*clearance-x,wy=obstacle.y+Math.sin(angle)*clearance-y;
      const len=Math.hypot(wx,wy);
      if(len>.001){dx=wx/len;dy=wy/len;}
    }
  }
  const step=Math.min(distance,maxStep);
  probe.setShape(ball(radius));probe.setTranslation({x,y});
  controller.computeColliderMovement(probe,{x:dx*step,y:dy*step},undefined,undefined,c=>eligible(room,c));
  const movement=controller.computedMovement();
  return{x:x+movement.x,y:y+movement.y};
}

// Preserve the existing gentle minion separation policy, but have Rapier
// supply the overlap normal and penetration depth instead of hand-written geometry.
export function separateMinions(room:GameRoomContext,units:MinionEntity[]):void{
  for(let i=0;i<units.length;i++)for(let j=i+1;j<units.length;j++){
    const a=units[i],b=units[j];
    if(!a.alive||!b.alive||a.knockback||b.knockback)continue;
    const reach=a.radius+b.radius-2;
    if(Math.abs(a.x-b.x)>=reach||Math.abs(a.y-b.y)>=reach)continue;
    const contact=ball(a.radius-1).contactShape(a,0,ball(b.radius-1),b,0,0);
    if(!contact||contact.distance>=0)continue;
    const push=-contact.distance*.25;
    Object.assign(a,clampToBridge(room,a.x-contact.normal1.x*push,a.y-contact.normal1.y*push,a.radius));
    Object.assign(b,clampToBridge(room,b.x+contact.normal1.x*push,b.y+contact.normal1.y*push,b.radius));
  }
}
