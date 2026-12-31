import {freeProjectileRay,projectedReturn,PROJECTILE_HEIGHT,projectileWallMargin} from './projectilePlane.js';
import {bushVisibleToTeam} from './worldVisibility.js';
import {captureFollowEpoch,withFollowEpoch} from './skillFollow.js';
import type { GameRoomContext, PlayerEntity, CombatUnit, MinionEntity } from './types.js';
import type { SkillKey, Team, ProjectileLaunch, SnapshotProjectile } from './protocol.js';
import { BRIDGE_LEFT, BRIDGE_RIGHT, BRIDGE_TOP, BRIDGE_BOTTOM } from './constants.js';
import { clampToBridge, rayCircle } from './physics.js';
import {COMBAT_TUNING} from './champions.js';
import {isUntargetable} from './heroKits.js';
import { applyCC,getStructureInvulnerable } from './combat.js';
import { startKnockback } from './skillDashes.js';
import {projectileForTeam,projectileLaunch,inheritLaunchVisibility,protectLaunchVisibility,recordProjectileEnd} from './projectileTimeline.js';
import {emitBraumBlock,findBraumIntercept,withProjectileDirection} from './braumDefense.js';

export function beginCast(p:PlayerEntity,skill:SkillKey,mana:number,cd:number,castSeconds=0):boolean{
  if(!p.alive||p.cooldowns[skill]>0||p.mp<mana)return false;
  p.mp-=mana;p.cooldowns[skill]=cd;
  if(castSeconds>0){
    p.aaWindup=0;p.aaWindupTargetId=null;p.aaEmpoweredSnapshot=false;
    p.castSkill=skill;p.anim='cast';p.animTimer=castSeconds;
  }
  return true;
}
export function direction(p:{x:number;y:number;facing?:number},tx:number,ty:number){
  const length=Math.hypot(tx-p.x,ty-p.y);
  const angle=length>.001?Math.atan2(ty-p.y,tx-p.x):p.facing??0;
  return{dx:Math.cos(angle),dy:Math.sin(angle),angle};
}
export function enemyTarget(room:GameRoomContext,p:PlayerEntity,targetId:string|undefined,range:number,skill:SkillKey,queueOutOfRange=true):CombatUnit|null{
  const t=targetId?room.getUnit(targetId):null;
  if(!t||!t.alive||t.team===p.team||t.kind==='structure'||(t.kind==='player'&&!room.isEnemyVisibleToTeam(t,p.team)))return null;
  if(Math.hypot(t.x-p.x,t.y-p.y)>range+t.radius){
    if(!queueOutOfRange)return null;
    p.pendingCast={skill,targetId:t.id};p.moveTarget={x:t.x,y:t.y};p.attackTargetId=null;p.attackMoveTarget=null;p.aaWindup=0;p.aaWindupTargetId=null;
    return null;
  }
  p.pendingCast=null;return t;
}
function enemies(room:GameRoomContext,p:PlayerEntity):CombatUnit[]{
  return room.getTeamUnits(p.team==='blue'?'red':'blue').filter(t=>t.alive&&t.kind!=='structure');
}
export function enemiesInRadius(room:GameRoomContext,p:PlayerEntity,x:number,y:number,radius:number):CombatUnit[]{
  return enemies(room,p).filter(t=>Math.hypot(t.x-x,t.y-y)<=radius+t.radius);
}
export function coneTargets(room:GameRoomContext,p:PlayerEntity,tx:number,ty:number,range:number,halfAngle:number):CombatUnit[]{
  const d=direction(p,tx,ty);
  return enemies(room,p).filter(t=>{
    const dx=t.x-p.x,dy=t.y-p.y,len=Math.hypot(dx,dy);
    if(len>range+t.radius)return false;
    if(len<=t.radius)return true;
    const angle=Math.acos(Math.max(-1,Math.min(1,(dx*d.dx+dy*d.dy)/len)));
    return angle<=halfAngle+Math.asin(Math.min(1,t.radius/len));
  });
}
function rayHit(x:number,y:number,dx:number,dy:number,target:CombatUnit,radius:number):number|null{
  if(Math.hypot(target.x-x,target.y-y)<=target.radius+radius)return 0;
  return rayCircle(x,y,dx,dy,target.x,target.y,target.radius+radius);
}
export function lineTargets(room:GameRoomContext,p:PlayerEntity,tx:number,ty:number,range:number,radius:number):CombatUnit[]{
  const d=direction(p,tx,ty);
  return enemies(room,p).map(t=>({t,hit:rayHit(p.x,p.y,d.dx,d.dy,t,radius)}))
    .filter((v):v is {t:CombatUnit;hit:number}=>v.hit!==null&&v.hit<=range).sort((a,b)=>a.hit-b.hit).map(v=>v.t);
}
export function groundPoint(_room:GameRoomContext,p:PlayerEntity,tx:number,ty:number,range:number){
  const d=direction(p,tx,ty);const length=Math.min(range,Math.hypot(tx-p.x,ty-p.y));
  return {x:Math.max(BRIDGE_LEFT,Math.min(BRIDGE_RIGHT,p.x+d.dx*length)),y:Math.max(BRIDGE_TOP,Math.min(BRIDGE_BOTTOM,p.y+d.dy*length))};
}
export function addShield(p:PlayerEntity,amount:number,duration:number,reflect?:{sourceId:string;ratio:number},contributorId?:string):void{
  if(amount>0&&duration>0&&p.alive)p.shields.push({source:'other',amount,remaining:duration,contributorId:contributorId??reflect?.sourceId,reflect});
}
export function addMagicShield(p:PlayerEntity,amount:number,duration:number,contributorId?:string,blocksControl=false):void{
  if(amount>0&&duration>0&&p.alive)p.shields.push({source:'other',amount,remaining:duration,magicOnly:true,contributorId,blocksControl});
}
export function pullTarget(room:GameRoomContext,p:PlayerEntity,target:CombatUnit,stopGap:number,speed:number):void{
  if(target.kind==='structure'||!target.alive||(target.kind==='player'&&target.unstoppable))return;
  const dist=Math.hypot(target.x-p.x,target.y-p.y);
  const length=Math.max(0,dist-p.radius-target.radius-stopGap);
  if(length<=0)return;
  startKnockback(room,target,target.x+(target.x-p.x),target.y+(target.y-p.y),length,false,0,p.id,speed);
  applyCC(room,target,'knockback',length/speed,0,p.id);
}
export {applyCharm} from './charm.js';

export function dashToPoint(room:GameRoomContext,p:PlayerEntity,tx:number,ty:number,range:number,speed:number,onArrive:()=>void,onStep?:(startX:number,startY:number,endX:number,endY:number)=>void):boolean{
  if(!p.alive||p.rootRemaining>0||p.ccHardRemaining>0||p.charm||p.dash||speed<=0||!Number.isFinite(tx)||!Number.isFinite(ty))return false;
  const d=direction(p,tx,ty),distance=Math.min(range,Math.hypot(tx-p.x,ty-p.y));
  p.moveTarget=null;p.attackMoveTarget=null;p.pendingCast=null;p.attackTargetId=null;p.aaWindup=0;p.aaWindupTargetId=null;
  if(distance<=.001){onArrive();return true;}
  p.dash={kind:'hero_dash',startX:p.x,startY:p.y,targetX:p.x+d.dx*distance,targetY:p.y+d.dy*distance,dirX:d.dx,dirY:d.dy,maxDist:distance,traveled:0,speed,elapsed:0,maxDuration:distance/speed+COMBAT_TUNING.heroDashTimeGrace,onPointArrive:onArrive,onStep,followEpoch:captureFollowEpoch(p)};
  p.facing=d.angle;p.anim='dash';return true;
}

export function dashToTarget(room:GameRoomContext,p:PlayerEntity,target:CombatUnit,speed:number,onArrive:(target:CombatUnit)=>void,untargetable=false,behindTargetGap?:number):void{
  const d=direction(p,target.x,target.y),contact=p.radius+target.radius;
  const distance=Math.max(0,Math.hypot(target.x-p.x,target.y-p.y)+(behindTargetGap===undefined?-contact:contact+behindTargetGap));
  p.moveTarget=null;p.attackMoveTarget=null;p.pendingCast=null;p.attackTargetId=p.team===target.team?null:target.id;p.aaWindup=0;p.aaWindupTargetId=null;p.aaEmpoweredSnapshot=false;
  p.facing=d.angle;
  if(distance<=0){p.anim='idle';onArrive(target);return;}
  p.dash={kind:'hero_dash',startX:p.x,startY:p.y,targetX:target.x,targetY:target.y,
    dirX:d.dx,dirY:d.dy,maxDist:distance,traveled:0,speed,elapsed:0,maxDuration:distance/speed+COMBAT_TUNING.heroDashTimeGrace,targetId:target.id,onArrive,untargetable,behindTargetGap,followEpoch:captureFollowEpoch(p)};
  p.anim='dash';
}
export interface LineVisualEnd{projectileId:string;launch:ProjectileLaunch;visual:string;traveled:number}
export interface LineOptions{
  tx:number;ty:number;range:number;radius:number;speed:number;visual:string;wallMargin?:number;
  maxHits?:number;blockable?:boolean;onTravel?:(x:number,y:number,traveled:number)=>void;targetTeam?:'enemy'|'ally'|'none';championsOnly?:boolean;includeStructures?:boolean;
  homeToCaster?:boolean;cancelWhenOwnerReset?:boolean;stopTravel?:()=>boolean;parkedBladeId?:string;previousProjectileId?:string;
  aimDistance?:number;aimVisual?:string;returnFrom?:LineVisualEnd;startX?:number;startY?:number;revealRadius?:number;onHit?:(target:CombatUnit,traveled:number)=>void;onEnd?:(x:number,y:number,visualEnd:LineVisualEnd)=>void;
}
interface Shot extends LineOptions{
  id:string;ownerId:string;team:Team;color:string;x:number;y:number;dx:number;dy:number;traveled:number;visualHeight?:number;hits:Set<string>;ownerState:PlayerEntity['heroState'];launch:ProjectileLaunch;
}
export interface ZoneOptions{
  x:number;y:number;radius:number;duration:number;visual:string;
  angle?:number;visualHeight?:number;onTick?:(dt:number)=>void;onEnd?:()=>void;reveal?:boolean;cancelWhenOwnerReset?:boolean;linkedTargetIds?:string[];armSeconds?:number;visibility?:'owner'|'bush'|'internal';
}
export interface Zone extends ZoneOptions{
  id:string;ownerId:string;team:Team;color:string;remaining:number;ownerState:PlayerEntity['heroState'];followEpoch:number|null;
}
interface Runtime{shots:Shot[];zones:Zone[]}
const runtimes=new WeakMap<GameRoomContext,Runtime>();
const inRuntimeUpdate=new WeakSet<GameRoomContext>();
function runtime(room:GameRoomContext):Runtime{
  let r=runtimes.get(room);
  if(!r){r={shots:[],zones:[]};runtimes.set(room,r);}
  return r;
}
export function clearAbilityRuntime(room:GameRoomContext):void{runtimes.delete(room);}
export function launchLine(room:GameRoomContext,p:PlayerEntity,o:LineOptions):void{
  if(o.range<=0||o.speed<=0||o.radius<=0)return;
  const baseX=o.startX??p.x,baseY=o.startY??p.y,base=direction({x:baseX,y:baseY,facing:p.facing},o.tx,o.ty);
  const fromCaster=!o.homeToCaster&&Math.hypot(baseX-p.x,baseY-p.y)<.01;
  const facing=o.visual==='ashe_w'?p.facing:base.angle;
  const aimDistance=o.aimDistance??Math.hypot(o.tx-baseX,o.ty-baseY);
  const id='shot_'+room.nextEntityId++;
  const ray=fromCaster?freeProjectileRay({x:baseX,y:baseY},o.aimVisual??o.visual,facing,aimDistance,o.range,
    o.visual==='lucian_r'?Number(id.split('_').at(-1))%2:undefined,o.visual==='ashe_w'?base.angle-facing:0):undefined;
  const x=ray?.x??baseX,y=ray?.y??baseY,d=ray??base;
  const range=ray?.length??o.range,visualHeight=ray?.height??(projectedReturn(o.visual)?PROJECTILE_HEIGHT:undefined);
  const wallMargin=o.wallMargin??projectileWallMargin(x,y,o.radius,{bridgeLeft:BRIDGE_LEFT,bridgeRight:BRIDGE_RIGHT,bridgeTop:BRIDGE_TOP,bridgeBottom:BRIDGE_BOTTOM});
  const epoch=captureFollowEpoch(p);
  const wrapped={...o,wallMargin,onTravel:o.onTravel?(x:number,y:number,traveled:number)=>withFollowEpoch(p,epoch,()=>o.onTravel!(x,y,traveled)):undefined,onHit:o.onHit?(target:CombatUnit,traveled:number)=>withFollowEpoch(p,epoch,()=>o.onHit!(target,ray?Math.hypot(x-baseX+d.dx*traveled,y-baseY+d.dy*traveled):traveled)):undefined,onEnd:o.onEnd?(x:number,y:number,source:LineVisualEnd)=>withFollowEpoch(p,epoch,()=>o.onEnd!(x,y,source)):undefined};
  const launch=projectileLaunch(room,x,y,fromCaster,facing,range,p.championId,undefined,p,inRuntimeUpdate.has(room));
  if(launch.fromCaster||o.homeToCaster)launch.aimDistance=aimDistance;
  if(o.homeToCaster)protectLaunchVisibility(room,launch,p);
  const source=o.returnFrom,previous=source?.launch;
  if(source&&previous?.aimDistance!==undefined&&previous.facing!==undefined&&previous.distance!==undefined){
    launch.returnOrigin={visual:source.visual,facing:previous.facing,distance:previous.distance,aimDistance:previous.aimDistance,traveled:source.traveled};
    inheritLaunchVisibility(launch,previous);
  }
  runtime(room).shots.push({...wrapped,id,range,visualHeight,ownerId:p.id,ownerState:p.heroState,team:p.team,color:p.themeColor.light,x,y,dx:d.dx,dy:d.dy,traveled:0,hits:new Set(),launch});
}
export function launchHoming(room:GameRoomContext,p:PlayerEntity,target:CombatUnit,o:{speed:number;radius:number;visual:string;damage:number;dmgType:'physical'|'magic'|'true';startX?:number;startY?:number;resolveDamage?:(target:CombatUnit)=>number;onHit?:(target:CombatUnit,dealt:number)=>void}):void{
  const x=o.startX??p.x,y=o.startY??p.y;
  const visualLaunch=projectileLaunch(room,x,y,o.startX===undefined&&o.startY===undefined,Math.atan2(target.y-y,target.x-x),Math.hypot(target.x-x,target.y-y),p.championId,target.kind,p,inRuntimeUpdate.has(room));
  room.projectiles.push({visualLaunch,id:'proj_'+room.nextEntityId++,kind:'hero_homing',visual:o.visual,team:p.team,ownerId:p.id,ownerColor:p.themeColor.light,targetId:target.id,x:o.startX??p.x,y:o.startY??p.y,vx:0,vy:0,speed:o.speed,radius:o.radius,damage:o.damage,resolveDamage:o.resolveDamage,dmgType:o.dmgType,sourceTag:'skill',followEpoch:captureFollowEpoch(p),onHit:o.onHit});
}
export function addZone(room:GameRoomContext,p:PlayerEntity,o:ZoneOptions):string{
  const zone={...o,followEpoch:captureFollowEpoch(p),id:'zone_'+room.nextEntityId++,ownerId:p.id,ownerState:p.heroState,team:p.team,color:p.themeColor.light,remaining:o.duration};
  runtime(room).zones.push(zone);return zone.id;
}
export function findZone(room:GameRoomContext,p:PlayerEntity,visual:string):Zone|undefined{
  return runtime(room).zones.find(z=>z.ownerId===p.id&&z.visual===visual);
}
export function removeZone(room:GameRoomContext,p:PlayerEntity,visual:string):boolean{
  const r=runtime(room),i=r.zones.findIndex(z=>z.ownerId===p.id&&z.visual===visual);
  if(i<0)return false;r.zones.splice(i,1);return true;
}
export function removeZoneById(room:GameRoomContext,p:PlayerEntity,id:string):boolean{
  const r=runtime(room),i=r.zones.findIndex(z=>z.ownerId===p.id&&z.id===id);
  if(i<0)return false;r.zones.splice(i,1);return true;
}
function ownerInvalidForAbility(room:GameRoomContext,p:PlayerEntity,ability:{cancelWhenOwnerReset?:boolean;ownerState:PlayerEntity['heroState']}):boolean{
  return room.players.get(p.id)!==p||!!ability.cancelWhenOwnerReset&&(!p.alive||p.heroState!==ability.ownerState);
}
export function detonateZone(room:GameRoomContext,p:PlayerEntity,visual:string,recast=false):boolean{
  const r=runtime(room),i=r.zones.findIndex(z=>z.ownerId===p.id&&z.visual===visual);
  if(i<0)return false;
  const [z]=r.zones.splice(i,1);if(ownerInvalidForAbility(room,p,z))return false;
  withFollowEpoch(p,recast?captureFollowEpoch(p):z.followEpoch,()=>z.onEnd?.());return true;
}
export function hasScoutVision(room:GameRoomContext,target:Pick<PlayerEntity,'x'|'y'|'radius'>,team:Team):boolean{
  const r=runtime(room);
  return r.zones.some(z=>z.reveal&&z.team===team&&Math.hypot(z.x-target.x,z.y-target.y)<=z.radius+target.radius)||r.shots.some(s=>s.revealRadius&&s.team===team&&Math.hypot(s.x-target.x,s.y-target.y)<=s.revealRadius+target.radius);
}
function wallDistance(s:Shot,max:number):number{
  const m=s.wallMargin??s.radius;
  let distance=max;
  if(s.dx>1e-9)distance=Math.min(distance,(BRIDGE_RIGHT-m-s.x)/s.dx);
  if(s.dx< -1e-9)distance=Math.min(distance,(BRIDGE_LEFT+m-s.x)/s.dx);
  if(s.dy>1e-9)distance=Math.min(distance,(BRIDGE_BOTTOM-m-s.y)/s.dy);
  if(s.dy< -1e-9)distance=Math.min(distance,(BRIDGE_TOP+m-s.y)/s.dy);
  return Math.max(0,distance);
}
const lineVisualEnd=(s:Shot):LineVisualEnd=>({projectileId:s.id,launch:s.launch,visual:s.visual,traveled:s.traveled});
function shotSnapshot(s:Shot):SnapshotProjectile{return{id:s.id,kind:'hero_skillshot',visual:s.visual,ownerId:s.ownerId,team:s.team,ownerColor:s.color,x:s.x,y:s.y,vx:s.dx*s.speed,vy:s.dy*s.speed,radius:s.radius,launch:s.launch,visualHeight:s.visualHeight,parkedBladeId:s.parkedBladeId,previousProjectileId:s.previousProjectileId};}
function finishShot(room:GameRoomContext,r:Runtime,s:Shot):void{
  recordProjectileEnd(room,shotSnapshot(s));const index=r.shots.indexOf(s);if(index>=0)r.shots.splice(index,1);
}
function shotOwnerInvalid(room:GameRoomContext,p:PlayerEntity,s:Shot):boolean{
  return ownerInvalidForAbility(room,p,s)||!!s.homeToCaster&&!p.alive;
}
export function updateAbilityRuntime(room:GameRoomContext,dt:number):void{
  const r=runtime(room);
  inRuntimeUpdate.add(room);
  try{
  for(const s of [...r.shots]){
    const p=room.players.get(s.ownerId);
    if(!p||shotOwnerInvalid(room,p,s)){finishShot(room,r,s);continue;}
    if(s.stopTravel?.()){finishShot(room,r,s);s.onEnd?.(s.x,s.y,lineVisualEnd(s));continue;}
    let homeDistance=Infinity;
    if(s.homeToCaster){
      homeDistance=Math.hypot(p.x-s.x,p.y-s.y);
      if(homeDistance<=.001){recordProjectileEnd(room,shotSnapshot(s),p.x,p.y);r.shots.splice(r.shots.indexOf(s),1);s.onEnd?.(p.x,p.y,lineVisualEnd(s));continue;}
      s.dx=(p.x-s.x)/homeDistance;s.dy=(p.y-s.y)/homeDistance;
    }
    const requested=Math.min(s.speed*dt,s.range-s.traveled,homeDistance),length=s.homeToCaster?requested:wallDistance(s,requested);
    const intercept=s.blockable!==false&&s.targetTeam!=='none'&&s.targetTeam!=='ally'
      ?findBraumIntercept(room,s.team,s.x,s.y,s.dx,s.dy,length,s.radius):undefined;
    const travelLimit=intercept?.distance??length;
    const targets=s.targetTeam==='none'?[]:room.getTeamUnits(s.targetTeam==='ally'?p.team:p.team==='blue'?'red':'blue')
      .filter(t=>t.alive&&t.id!==p.id&&(t.kind!=='structure'||s.includeStructures&&!getStructureInvulnerable(room,t))&&(t.kind!=='player'||!isUntargetable(t))&&(!s.championsOnly||t.kind==='player'||s.includeStructures&&t.kind==='structure')&&!s.hits.has(t.id)&&t.id!==intercept?.target.id)
      .map(t=>({t,d:rayHit(s.x,s.y,s.dx,s.dy,t,s.radius)}))
      .filter((v):v is {t:CombatUnit;d:number}=>v.d!==null&&v.d<=travelLimit)
      .sort((a,b)=>a.d-b.d);
    let finished=false,blocked=false,aborted=false;
    for(const {t,d} of targets){
      if(!t.alive)continue;
      s.hits.add(t.id);withProjectileDirection(t,s.dx,s.dy,()=>s.onHit?.(t,s.traveled+d));
      // Reflection may reset the caster inside this very hit. Cancel only
      // owner-bound shots; already-fired ordinary missiles still resolve.
      if(shotOwnerInvalid(room,p,s)){s.x+=s.dx*d;s.y+=s.dy*d;s.traveled+=d;aborted=finished=true;break;}
      if(s.hits.size>=(s.maxHits??Infinity)){
        s.x+=s.dx*d;s.y+=s.dy*d;s.traveled+=d;finished=true;break;
      }
    }
    if(!finished&&intercept){
      s.x+=s.dx*travelLimit;s.y+=s.dy*travelLimit;s.traveled+=travelLimit;
      emitBraumBlock(room,s.x,s.y,s.radius);
      // A previously pierced Braum may still stop a returning/crossing shot,
      // but a single projectile must never damage him twice.
      if(intercept.target.alive&&!s.hits.has(intercept.target.id)){
        s.hits.add(intercept.target.id);
        withProjectileDirection(intercept.target,s.dx,s.dy,()=>s.onHit?.(intercept.target,s.traveled));
        if(shotOwnerInvalid(room,p,s))aborted=true;
      }
      finished=blocked=true;
    }
    if(aborted){finishShot(room,r,s);continue;}
    if(!finished){s.x+=s.dx*length;s.y+=s.dy*length;s.traveled+=length;}
    s.onTravel?.(s.x,s.y,s.traveled);
    if(shotOwnerInvalid(room,p,s)){finishShot(room,r,s);continue;}
    if(finished||length<requested-.001||s.traveled>=s.range-.001||length>=homeDistance-.001){
      finishShot(room,r,s);
      // Ground/explosion/return endpoints keep their existing impact behavior,
      // but the intercepted line can never continue through the shield.
      if(blocked&&intercept)withProjectileDirection(intercept.target,s.dx,s.dy,()=>s.onEnd?.(s.x,s.y,lineVisualEnd(s)));
      else s.onEnd?.(s.x,s.y,lineVisualEnd(s));
    }
  }
  for(const z of [...r.zones]){
    if(!r.zones.includes(z))continue;
    const p=room.players.get(z.ownerId);
    if(!p||ownerInvalidForAbility(room,p,z)){r.zones.splice(r.zones.indexOf(z),1);continue;}
    const elapsed=Math.min(dt,z.remaining);z.remaining-=dt;withFollowEpoch(p,z.followEpoch,()=>z.onTick?.(elapsed));
    if(!r.zones.includes(z))continue;
    if(ownerInvalidForAbility(room,p,z)){r.zones.splice(r.zones.indexOf(z),1);continue;}
    if(z.remaining<=0){r.zones.splice(r.zones.indexOf(z),1);withFollowEpoch(p,z.followEpoch,()=>z.onEnd?.());}
  }
  }finally{inRuntimeUpdate.delete(room);}
}
export function abilitySnapshot(room:GameRoomContext,viewerTeam:Team){
  const r=runtime(room),ended=room.matchState==='ended';
  return{
    projectiles:r.shots.map(s=>projectileForTeam(shotSnapshot(s),viewerTeam,ended)),
    zones:r.zones.filter(z=>{
      if(z.visibility==='internal')return false;
      if(z.team===viewerTeam)return true;
      if(z.reveal&&z.visual==='ashe_vision')return false;
      if(ended)return true;
      if(z.visibility==='owner'){const owner=room.players.get(z.ownerId);return !!owner&&room.isEnemyVisibleToTeam(owner,viewerTeam,true);}
      if(z.visibility==='bush'){const point={x:z.x,y:z.y,radius:0};return bushVisibleToTeam(room,point,viewerTeam)||hasScoutVision(room,point,viewerTeam);}
      return true;
    }).map(z=>({id:z.id,ownerId:z.ownerId,team:z.team,visual:z.visual,color:z.color,x:z.x,y:z.y,radius:z.radius,remaining:z.remaining,duration:z.duration,...(z.angle===undefined?{}:{angle:z.angle}),...(z.visualHeight===undefined?{}:{visualHeight:z.visualHeight}),...(z.armSeconds===undefined?{}:{armed:z.duration-z.remaining+1e-8>=z.armSeconds}),linkedTargetIds:z.linkedTargetIds?.filter(id=>{const t=room.getUnit(id);return t?.alive&&(t.kind!=='player'||room.isEnemyVisibleToTeam(t,viewerTeam,true));})}))
  };
}
export function summonTibbers(room:GameRoomContext,p:PlayerEntity,o:{x:number;y:number;duration:number;hp:number;radius:number;ad:number;armor:number;mr:number;range:number;as:number;ms:number;auraRadius:number;auraDps:number}):void{
  for(const m of room.minions.values())if(m.summon?.ownerId===p.id)room.minions.delete(m.id);
  const pos=clampToBridge(room,o.x,o.y,o.radius);
  const m:MinionEntity={kind:'minion',id:'tibbers_'+room.nextEntityId++,team:p.team,minionType:'melee',attackTimer:0,
    ...pos,z:0,radius:o.radius,facing:p.facing,hp:o.hp,maxHp:o.hp,ad:o.ad,armor:o.armor,mr:o.mr,range:o.range,as:o.as,ms:o.ms,aaCooldown:0,alive:true,
    ccHardType:null,ccHardRemaining:0,rootRemaining:0,slowPct:0,slowRemaining:0,asSlowPct:0,asSlowRemaining:0,armorShredRemaining:0,knockback:null,
    vayneWStacksBy:new Map(),viWStacksBy:new Map(),recentDamagers:new Map(),summon:{ownerId:p.id,remaining:o.duration,auraRadius:o.auraRadius,auraDps:o.auraDps,auraTimer:0}};
  room.minions.set(m.id,m);
}
