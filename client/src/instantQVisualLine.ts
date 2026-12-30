import {pantheonSpearMuzzle,swainQMuzzle,PROJECTILE_HEIGHT} from '../../server/src/projectilePlane';
type Point={x:number;y:number};
type Line={x:number;y:number;x2?:number;y2?:number;angle?:number;visual?:string};
/** Immediate thrust and fan bolts keep their existing ground hit tests.
 * Each fan ray uses its authority center. The art tip only determines
 * forward clearance, not the direction. Committed facing, not each fan bolt, selects the atlas tip. */
export function instantQVisualLine(v:Line):{start:Point;end:Point;dx:number;dy:number;length:number;angle:number}|undefined{
  if(v.x2===undefined||v.y2===undefined)return;
  const dx=v.x2-v.x,dy=v.y2-v.y;
  if(!Number.isFinite(dx+dy)||Math.hypot(dx,dy)<1)return;
  const facing=v.angle??Math.atan2(dy,dx);
  const a=v.visual==='pantheon_q'?pantheonSpearMuzzle(facing):
    v.visual==='swain_q'||v.visual==='swain_r_q'?swainQMuzzle(facing,v.visual==='swain_r_q'):undefined;
  if(!a)return;
  const n=Math.hypot(dx,dy),ux=dx/n,uy=dy/n,lead=Math.max(0,Math.min(n-1,a.x*ux+(a.y+PROJECTILE_HEIGHT)*uy));
  const start={x:v.x+ux*lead,y:v.y+uy*lead-PROJECTILE_HEIGHT},end={x:v.x2,y:v.y2-PROJECTILE_HEIGHT};
  const sx=end.x-start.x,sy=end.y-start.y,length=Math.hypot(sx,sy);
  if(length<1)return;
  return {start,end,dx:sx,dy:sy,length,angle:Math.atan2(sy,sx)};
}
