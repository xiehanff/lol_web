import type {SnapshotProjectile,SnapshotZone} from './protocol';
import {PROJECTILE_HEIGHT} from '../../server/src/projectilePlane';

export const TALON_BLADE_CELL=256;
export const TALON_BLADE_KEY='talon-blades-v2:3';
export const TALON_BLADE_FRAMES={
  'w-out':[0,0],'w-return':[256,0],'r-out':[0,0],'r-return':[256,0],
} as const;
export type TalonBladeFrame=keyof typeof TALON_BLADE_FRAMES;
export type TalonBladePose={frame:TalonBladeFrame;x:number;y:number;angle:number;size:number};
let art:HTMLImageElement|undefined,loading:Promise<boolean>|undefined;

export function getTalonBladeArt(){return art;}
/** Decode once before battle; the atlas only holds two shared authored RGBA frames. */
export function loadTalonBladeArt():Promise<boolean>{
  if(art)return Promise.resolve(true);
  if(loading)return loading;
  loading=new Promise<boolean>(resolve=>{
    const im=new Image();let done=false;
    const finish=(ok:boolean)=>{
      if(done)return;done=true;clearTimeout(timer);im.onload=im.onerror=null;
      if(ok)art=im;resolve(ok);
    };
    const timer=setTimeout(()=>finish(false),8000);
    im.onload=()=>finish(im.naturalWidth===TALON_BLADE_CELL*2&&im.naturalHeight===TALON_BLADE_CELL);
    im.onerror=()=>finish(false);im.src='/art/talon-blades/atlas.png?rev=3';
  }).then(ok=>{if(!ok)loading=undefined;return ok;});
  return loading;
}
function blade(frame:TalonBladeFrame,x:number,y:number,angle:number):TalonBladePose|undefined{
  if(!Number.isFinite(x+y+angle))return;
  // Same circular weapon, metal diameter and hub for W and R.
  return{frame,x,y,angle,size:40};
}
/** Balanced W/R crescent blades spin independently of the collision ray.
 * One shared battle clock preserves phase when a new return projectile id
 * is introduced, even when an opposing viewer lacks launch metadata. */
export function talonBladeSpinAngle(clock:number):number{
  return Number.isFinite(clock)?(clock%.4)*Math.PI*5:0;
}
/** Render-frame inputs already use the public body plane. */
export function talonBladePose(p:SnapshotProjectile,spinClock=0):TalonBladePose|undefined{
  const v=p.visual;
  const frame=v==='talon_w_out'?'w-out':v==='talon_w_return'?'w-return':v==='talon_r_out'?'r-out':v==='talon_r_return'?'r-return':undefined;
  if(!frame)return;
  return blade(frame,p.x,p.y,talonBladeSpinAngle(spinClock));
}
/** R's stationary collision centers still spin visually on the same clock.
 * Preserve the body's public height; heading is no longer an art rotation. */
export function talonParkedBladePose(zone:SnapshotZone,spinClock=0):TalonBladePose|undefined{
  if(zone.visual!=='talon_r_blade')return;
  return blade('r-out',zone.x,zone.y-(zone.visualHeight??PROJECTILE_HEIGHT),talonBladeSpinAngle(spinClock));
}
function drawBlade(ctx:CanvasRenderingContext2D,pose:TalonBladePose):boolean{
  if(!art)return false;
  const [sx,sy]=TALON_BLADE_FRAMES[pose.frame],half=pose.size/2;
  ctx.save();ctx.translate(pose.x,pose.y);ctx.rotate(pose.angle);
  ctx.drawImage(art,sx,sy,TALON_BLADE_CELL,TALON_BLADE_CELL,-half,-half,pose.size,pose.size);
  ctx.restore();return true;
}
/** Canvas path uses the exact same authored frame and anchor as the native
 * texture pool; do not precede this function with a translate or rotate. */
export function drawTalonBlade(ctx:CanvasRenderingContext2D,p:SnapshotProjectile,spinClock=0):boolean{
  const pose=talonBladePose(p,spinClock);return !!pose&&drawBlade(ctx,pose);
}
export function drawTalonParkedBlade(ctx:CanvasRenderingContext2D,z:SnapshotZone,spinClock=0):boolean{
  const pose=talonParkedBladePose(z,spinClock);return !!pose&&drawBlade(ctx,pose);
}
