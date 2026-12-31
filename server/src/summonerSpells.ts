import {markPositionDiscontinuity} from './positionDiscontinuity.js';
import config from './config/summoners.json' with {type:'json'};
import type {SkillGeometry} from './champions.js';
import type {CombatUnit,GameRoomContext,PlayerEntity} from './types.js';
import {recordControlContribution} from './growthRewards.js';
import {applyCC,applyDamage} from './combat.js';
import {addShield,dashToTarget,direction,launchLine} from './heroRuntime.js';
import {heroKitFor,isUntargetable} from './heroKits.js';
import {sweepTerrain} from './physics.js';
import {talonStealthActive,recallTalonForSummoner} from './talonSkills.js';
import {cancelFollow} from './skillFollow.js';

export type SummonerId=keyof typeof config;
export type SummonerSlot='D'|'F';
export interface SummonerState{
  id:SummonerId;name:string;description:string;cd:number;maxCd:number;
  active?:boolean;activeTimer?:number;activeDuration?:number;geometry?:SkillGeometry;
  markedCast?:{targetId:string;range:number};
}
const slots=['D','F'] as const;
const defaultPair:readonly [SummonerId,SummonerId]=['flash','snowball'];
const names=(value:unknown):value is SummonerId=>typeof value==='string'&&Object.hasOwn(config,value);
const fade=(n:number,dt:number):number=>Math.max(0,n-dt);
const slotIndex=(slot:SummonerSlot):number=>slot==='D'?0:1;
const stateKey=(slot:SummonerSlot,key:string):string=>`${slot}:${key}`;
const state=(p:PlayerEntity,slot:SummonerSlot,key:string):number=>p.summonerState[stateKey(slot,key)]??0;
const set=(p:PlayerEntity,slot:SummonerSlot,key:string,n:number):void=>{p.summonerState[stateKey(slot,key)]=n;};
export const summonerCatalog=config;

export function normalizeSummoners(input:unknown):[SummonerId,SummonerId]{
  if(Array.isArray(input)&&input.length===2&&names(input[0])&&names(input[1])&&input[0]!==input[1])return [input[0],input[1]];
  return [...defaultPair];
}
export function resetSummoners(p:PlayerEntity):void{
  p.summoners=normalizeSummoners(p.summoners);
  p.summonerCooldowns={D:0,F:0};p.summonerState={};p.summonerTargets={};p.exhaust=undefined;
}

function clearMark(p:PlayerEntity,slot:SummonerSlot):void{
  set(p,slot,'mark',0);delete p.summonerTargets[slot];
}
export function tickSummoners(room:GameRoomContext,p:PlayerEntity,dt:number):void{
  for(const slot of slots){
    p.summonerCooldowns[slot]=p.devTraining?.noCooldown?0:fade(p.summonerCooldowns[slot],dt);
  }
  if(!p.alive){
    // Keep cooldowns ticking through death; replace the state identity so a
    // late snowball collision from the previous life cannot recreate a mark.
    if(Object.keys(p.summonerState).length>0||Object.keys(p.summonerTargets).length>0){p.summonerState={};p.summonerTargets={};}
    p.exhaust=undefined;
    return;
  }
  for(const slot of slots){
    for(const key of ['ghost','barrier','flight','mark'])set(p,slot,key,fade(state(p,slot,key),dt));
    const targetId=p.summonerTargets[slot];
    if(targetId){
      const target=room.getUnit(targetId);
      if(state(p,slot,'mark')<=0||!target?.alive||target.team===p.team)clearMark(p,slot);
    }
  }
  if(p.exhaust){p.exhaust.remaining=fade(p.exhaust.remaining,dt);if(p.exhaust.remaining<=0)p.exhaust=undefined;}
}
export function summonerGhostRemaining(p:PlayerEntity):number{
  if(!p.alive)return 0;
  return Math.max(...slots.map(slot=>state(p,slot,'ghost')));
}
export function summonerMoveMultiplier(p:PlayerEntity):number{
  return summonerGhostRemaining(p)>0?1+config.ghost.moveSpeedPct:1;
}

export function hasSummonerMark(p:PlayerEntity,targetId:string):boolean{
  return p.joined&&p.alive&&slots.some(slot=>p.summoners[slotIndex(slot)]==='snowball'&&p.summonerTargets[slot]===targetId&&state(p,slot,'mark')>0);
}

function mobilizable(p:PlayerEntity):boolean{
  return p.rootRemaining<=0&&!p.dash&&!p.knockback&&!p.viQCharging&&heroKitFor(p.championId)?.canMove?.(p)!==false;
}
function clearOrders(p:PlayerEntity):void{
  cancelFollow(p);
  p.moveTarget=null;p.attackMoveTarget=null;p.attackTargetId=null;p.pendingCast=null;p.resumeAttackOnlyInRange=false;
  p.aaWindup=0;p.aaWindupTargetId=null;p.aaEmpoweredSnapshot=false;
  if(p.anim==='attack'||p.anim==='walk'){p.anim='idle';p.animTimer=0;}
}
function markTargetValid(room:GameRoomContext,p:PlayerEntity,slot:SummonerSlot):CombatUnit|null{
  const id=p.summonerTargets[slot];const t=id?room.getUnit(id):null;
  if(state(p,slot,'mark')<=0||!t?.alive||t.team===p.team||t.kind==='structure')return null;
  if(t.kind==='player'&&isUntargetable(t))return null;
  return t;
}

export function castSummoner(room:GameRoomContext,p:PlayerEntity,slot:SummonerSlot,tx?:number,ty?:number,targetId?:string):boolean{
  if(slot!=='D'&&slot!=='F')return false;
  if(!p.joined||!p.alive||p.trainingDummy||room.matchState==='ended'||p.ccHardRemaining>0||p.charm||p.knockback||p.silenceRemaining>0||isUntargetable(p))return false;
  if((tx!==undefined&&!Number.isFinite(tx))||(ty!==undefined&&!Number.isFinite(ty))||(targetId!==undefined&&typeof targetId!=='string'))return false;
  const id=p.summoners[slotIndex(slot)];
  if(!names(id))return false;
  const spec=config[id];
  const spend=()=>{p.summonerCooldowns[slot]=spec.cooldown;};

  // Mark reactivation takes priority over the normal cooldown. The server's
  // captured mark is authoritative. Requiring its exact ID also prevents a
  // duplicate initial coordinate-only packet from accidentally triggering the dash.
  if(id==='snowball'&&state(p,slot,'mark')>0){
    const target=markTargetValid(room,p,slot);
    if(!target||!mobilizable(p)||Math.hypot(target.x-p.x,target.y-p.y)>config.snowball.recastRange+target.radius||
      targetId!==target.id)return false;
    clearMark(p,slot);clearOrders(p);recallTalonForSummoner(room,p);
    dashToTarget(room,p,target,config.snowball.dashSpeed,arrived=>{
      if(!p.alive||!arrived.alive)return;
      applyDamage(room,p,arrived,config.snowball.dashBaseDamage+config.snowball.dashDamagePerLevel*(p.level-1),'true','summoner');
      room.emitEffect({kind:'hero_area',x:arrived.x,y:arrived.y,radius:arrived.radius,color:'#c7e9ff'},arrived.kind==='player'?{subjectId:arrived.id}:undefined);
    });
    return true;
  }
  if(p.summonerCooldowns[slot]>0&&!p.devTraining?.noCooldown)return false;

  switch(id){
    case 'flash':{
      if(!mobilizable(p)||tx===undefined||ty===undefined)return false;
      const requested=Math.min(config.flash.range,Math.hypot(tx-p.x,ty-p.y));
      if(requested<=1e-6)return false;
      const aim=direction(p,tx,ty),distance=sweepTerrain(room,p.x,p.y,aim.dx,aim.dy,requested,p.radius);
      if(distance<=1e-6)return false;
      spend();clearOrders(p);
      const x=p.x,y=p.y;markPositionDiscontinuity(p);p.x+=aim.dx*distance;p.y+=aim.dy*distance;p.facing=aim.angle;
      room.emitEffect({kind:'hero_area',x,y,radius:p.radius,color:'#fef08a'},{subjectId:p.id});
      room.emitEffect({kind:'hero_line',x,y,x2:p.x,y2:p.y,radius:p.radius/3,color:'#fef08a'},{subjectId:p.id});
      room.emitEffect({kind:'hero_area',x:p.x,y:p.y,radius:p.radius,color:'#fef08a'},{subjectId:p.id});
      return true;
    }
    case 'ghost':
      if(state(p,slot,'ghost')>0)return false;
      spend();set(p,slot,'ghost',config.ghost.duration);
      room.emitEffect({kind:'hero_area',x:p.x,y:p.y,radius:p.radius,color:'#93c5fd'},{subjectId:p.id});
      return true;
    case 'barrier':
      if(state(p,slot,'barrier')>0)return false;
      spend();set(p,slot,'barrier',config.barrier.duration);
      addShield(p,config.barrier.baseShield+config.barrier.shieldPerLevel*(p.level-1),config.barrier.duration,undefined,p.id);
      room.emitEffect({kind:'hero_area',x:p.x,y:p.y,radius:p.radius,color:'#fde68a'},{subjectId:p.id});
      return true;
    case 'exhaust':{
      const target=targetId?room.getUnit(targetId):null;
      if(target?.kind!=='player'||!target.alive||target.team===p.team||!room.isEnemyVisibleToTeam(target,p.team)||
        Math.hypot(target.x-p.x,target.y-p.y)>config.exhaust.range+target.radius)return false;
      spend();recallTalonForSummoner(room,p);
      target.exhaust={remaining:config.exhaust.duration,damageReduction:config.exhaust.damageReduction};
      recordControlContribution(room,target,p.id);
      applyCC(room,target,'slow',config.exhaust.duration,config.exhaust.slowPct,p.id);
      room.emitEffect({kind:'hero_area',x:target.x,y:target.y,radius:target.radius,color:'#a5b4fc'},{subjectId:target.id});
      return true;
    }
    case 'snowball':{
      if(tx===undefined||ty===undefined||state(p,slot,'flight')>0||p.dash||p.knockback||p.viQCharging||(!talonStealthActive(p)&&heroKitFor(p.championId)?.canAttack?.(p)===false))return false;
      if(Math.hypot(tx-p.x,ty-p.y)<=1e-6)return false;
      const snow=config.snowball,ownerState=p.summonerState;
      spend();recallTalonForSummoner(room,p);set(p,slot,'flight',snow.range/snow.speed);
      const aim=direction(p,tx,ty);p.facing=aim.angle;
      launchLine(room,p,{tx,ty,range:snow.range,radius:snow.corridorRadius,speed:snow.speed,visual:'summoner_snowball',maxHits:1,cancelWhenOwnerReset:true,
        onHit(target){
          if(!p.alive||p.summonerState!==ownerState)return;
          applyDamage(room,p,target,snow.baseDamage+snow.damagePerLevel*(p.level-1),'true','summoner');
          if(target.alive){set(p,slot,'mark',snow.recastWindow);p.summonerTargets[slot]=target.id;}
          room.emitEffect({kind:'hero_area',x:target.x,y:target.y,radius:target.radius,color:'#e0f2fe'},target.kind==='player'?{subjectId:target.id}:undefined);
        },
        onEnd(){if(p.summonerState===ownerState)set(p,slot,'flight',0);}
      });
      return true;
    }
  }
}

export function remoteSummonerSnapshot(p:PlayerEntity):Record<SummonerSlot,SummonerState>|undefined{
  if(!p.alive)return undefined;
  const make=(slot:SummonerSlot):SummonerState=>{
    const id=p.summoners[slotIndex(slot)];
    const active=(id==='ghost'||id==='barrier')&&state(p,slot,id)>0;
    return {id,name:'',description:'',cd:0,maxCd:0,...(active?{active:true}:{})};
  };
  const D=make('D'),F=make('F');
  return D.active||F.active?{D,F}:undefined;
}

export function summonerSnapshot(p:PlayerEntity):Record<SummonerSlot,SummonerState>{
  const snapshot=(slot:SummonerSlot):SummonerState=>{
    const id=p.summoners[slotIndex(slot)],spec=config[id];
    const rawTimer=id==='ghost'?state(p,slot,'ghost'):id==='barrier'?state(p,slot,'barrier'):id==='snowball'?state(p,slot,'mark'):0;
    const timer=p.alive?rawTimer:0;
    const target=timer>0&&id==='snowball'?p.summonerTargets[slot]:undefined;
    const geometry:SkillGeometry|undefined=id==='flash'?{kind:'dash',range:config.flash.range}:
      id==='exhaust'?{kind:'target',range:config.exhaust.range}:
      id==='snowball'?(target?{kind:'target',range:config.snowball.recastRange}:{kind:'line',range:config.snowball.range,corridorRadius:config.snowball.corridorRadius}):undefined;
    return {id,name:spec.name,description:spec.description,cd:p.summonerCooldowns[slot],maxCd:spec.cooldown,
      active:timer>0,activeTimer:timer,activeDuration:timer>0?(id==='ghost'?config.ghost.duration:id==='barrier'?config.barrier.duration:config.snowball.recastWindow):undefined,geometry,...(target?{markedCast:{targetId:target,range:config.snowball.recastRange}}:{})};
  };
  return {D:snapshot('D'),F:snapshot('F')};
}
