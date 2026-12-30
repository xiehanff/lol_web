import type {SnapshotProjectile} from '../src/protocol.js';
/** Place an actual collision test target at a signed perpendicular
 * distance from the emitted authoritative ray, not the old foot ray. */
export function offsetFromRay(shot:SnapshotProjectile,at:{x:number;y:number},offset:number){
 const speed=Math.hypot(shot.vx,shot.vy),dx=shot.vx/speed,dy=shot.vy/speed;
 const d=(at.x-shot.x)*dx+(at.y-shot.y)*dy;
 at.x=shot.x+dx*d-dy*offset;at.y=shot.y+dy*d+dx*offset;
}
export function radialContact(shot:SnapshotProjectile,caster:{x:number;y:number},target:{x:number;y:number;radius:number}){
 const speed=Math.hypot(shot.vx,shot.vy),dx=shot.vx/speed,dy=shot.vy/speed;
 const x=target.x-shot.x,y=target.y-shot.y,p=x*dx+y*dy,n=x*dy-y*dx;
 const d=p-Math.sqrt((target.radius+shot.radius)**2-n*n);
 return Math.hypot(shot.x+dx*d-caster.x,shot.y+dy*d-caster.y);
}
