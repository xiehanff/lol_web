import {PROJECTILE_HEIGHT,muzzleArtLead} from '../../server/src/projectilePlane';

type Point={x:number;y:number};
type Line={x:number;y:number;x2?:number;y2?:number;angle?:number;aimDistance?:number};
/** Authority is center→pointer. The beam appears forward on that very axis,
 * never deviating to reach an off-axis authored staff. */
export function luxRVisualLine(v:Line):{start:Point;end:Point;dx:number;dy:number;length:number;angle:number}|undefined{
  if(v.x2===undefined||v.y2===undefined)return;
  const dx=v.x2-v.x,dy=v.y2-v.y,total=Math.hypot(dx,dy);
  if(!Number.isFinite(total)||total<1)return;
  const angle=Math.atan2(dy,dx),lead=Math.min(total-1,muzzleArtLead('lux_r',v.angle??angle,angle,v.aimDistance));
  const sx=dx/total*lead,sy=dy/total*lead;
  return{start:{x:v.x+sx,y:v.y-PROJECTILE_HEIGHT+sy},end:{x:v.x2,y:v.y2-PROJECTILE_HEIGHT},dx:dx-sx,dy:dy-sy,length:total-lead,angle};
}
