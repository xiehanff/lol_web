export type CameraPoint={x:number;y:number};
export const MAX_FOLLOW_SPEED=760; // world units/second, independent of snapshot arrival cadence
const FOLLOW_RESPONSE=15;

/** Keep normal predicted walking attached to the camera. Only forced motion
 * and unusually large corrections enter the bounded, time-based catch-up path. */
export class CameraFollow {
  private settling=false;
  private alive?:boolean;
  reset():void{this.settling=false;this.alive=undefined;}
  advance(current:CameraPoint,target:CameraPoint,dt:number,forced:boolean,alive:boolean,walkSpeed:number,viewport:CameraPoint):CameraPoint{
    const respawn=this.alive===false&&alive;this.alive=alive;
    const dx=target.x-current.x,dy=target.y-current.y,error=Math.hypot(dx,dy);
    // Respawns and distant teleports may cut; do not pan across the whole map
    // with the hero off the screen. Ordinary dashes stay within the viewport.
    if(respawn||Math.abs(dx)>viewport.x*.8||Math.abs(dy)>viewport.y*.8){this.settling=false;return target;}
    const seconds=Math.max(0,Math.min(.05,dt));
    const cap=MAX_FOLLOW_SPEED*seconds;
    if(!forced&&!this.settling&&error<=cap)return target;
    if(error<.75){this.settling=false;return target;}
    this.settling=true;
    const ease=error*(1-Math.exp(-FOLLOW_RESPONSE*seconds));
    // After a dash, catch up even when a fresh walk input is continuing.
    const catchup=forced?0:Math.max(120,walkSpeed*1.45)*seconds;
    const travel=Math.min(error,cap,Math.max(ease,catchup));
    if(travel>=error){this.settling=false;return target;}
    return {x:current.x+dx*travel/error,y:current.y+dy*travel/error};
  }
}

/** Smooth, decaying recoil instead of unrelated random camera jumps each frame. */
export class CameraShake {
  private remaining=0;private duration=0;private amplitude=0;private elapsed=0;
  reset():void{this.remaining=0;this.duration=0;this.amplitude=0;this.elapsed=0;}
  start(duration:number,amplitude:number):void{
    if(!this.remaining)this.elapsed=0;
    this.remaining=Math.max(this.remaining,duration);this.duration=this.remaining;
    this.amplitude=Math.min(4,Math.max(this.amplitude,amplitude));
  }
  advance(dt:number):CameraPoint{
    if(this.remaining<=0)return {x:0,y:0};
    this.remaining=Math.max(0,this.remaining-dt);this.elapsed+=dt;
    if(!this.remaining){this.reset();return {x:0,y:0};}
    const amp=this.amplitude*(this.remaining/this.duration)*Math.min(1,this.elapsed/.035);
    return {x:Math.sin(this.elapsed*2*Math.PI*12)*amp,y:Math.sin(this.elapsed*2*Math.PI*9)*amp};
  }
}
