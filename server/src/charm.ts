import {WORLD_COMBAT} from './champions.js';
import {hasControlShield} from './combatStats.js';
import {interruptForHardControl} from './combat.js';
import {heroKitFor,isUntargetable} from './heroKits.js';
import {recordControlContribution} from './growthRewards.js';
import {walkToward} from './physics.js';
import type {CombatUnit,GameRoomContext,PlayerEntity,MinionEntity} from './types.js';

export function applyCharm(room:GameRoomContext,source:PlayerEntity,target:CombatUnit,duration:number,speedPct:number):boolean{
  if(target.kind==='structure'||!target.alive||target.team===source.team||duration<=0||speedPct<=0||(target.kind==='player'&&(target.unstoppable||isUntargetable(target)||hasControlShield(target))))return false;
  if(target.kind==='player'){
    duration=heroKitFor(target.championId)?.modifyCCDuration?.(target,'charm',duration)??duration;
    if(duration<=0)return false;
    interruptForHardControl(room,target);
    target.moveTarget=null;target.attackTargetId=null;target.attackMoveTarget=null;target.pendingCast=null;
    target.aaWindup=0;target.aaWindupTargetId=null;target.dash=null;target.animTimer=0;target.anim='idle';
  }else target.attackTimer=0;
  if(!target.charm||duration>=target.charm.remaining)target.charm={sourceId:source.id,remaining:duration,speedPct};
  recordControlContribution(room,target,source.id);
  room.emitEffect({kind:'text',x:target.x,y:target.y-44,text:'魅惑!',color:'#f69ec9'},target.kind==='player'?{subjectId:target.id}:undefined);
  return true;
}

/** A charm overrides walk/attack orders, not roots or stronger displacement. */
export function advanceCharm(room:GameRoomContext,target:PlayerEntity|MinionEntity,dt:number):boolean{
  const c=target.charm;if(!c)return false;
  const source=room.players.get(c.sourceId);
  if(!source?.alive||!source.joined||source.team===target.team){target.charm=undefined;return false;}
  const elapsed=Math.min(dt,c.remaining);c.remaining-=dt;
  const free=!target.knockback&&target.ccHardRemaining<=0&&(target.kind!=='player'||!target.dash);
  if(free&&target.rootRemaining<=0){
    const dx=source.x-target.x,dy=source.y-target.y,dist=Math.hypot(dx,dy);
    const gap=Math.max(0,dist-target.radius-source.radius);
    const speed=target.kind==='player'?target.stats.ms:target.ms*(target.slowRemaining>0?Math.max(WORLD_COMBAT.minionAi.minSlowMultiplier,1-target.slowPct):1);
    const next=walkToward(room,target.x,target.y,source.x,source.y,target.radius,Math.min(gap,speed*c.speedPct*elapsed));
    const moved=Math.hypot(next.x-target.x,next.y-target.y);
    if(dist>0)target.facing=Math.atan2(dy,dx);
    target.x=next.x;target.y=next.y;
    if(target.kind==='player')target.anim=moved>.01?'walk':'idle';
  }else if(free&&target.kind==='player')target.anim='idle';
  if(c.remaining<=0)target.charm=undefined;
  return free;
}
