import {isUntargetable} from './heroKits.js';
import config from './config/leesin.json' with {type:'json'};
import {applyCC,applyDamage,applyHeal} from './combat.js';
import type {HeroKit} from './heroKit.js';
import {addShield,beginCast,dashToTarget,direction,enemiesInRadius,enemyTarget,launchLine,lineTargets} from './heroRuntime.js';
import {sweepTerrain} from './physics.js';
import {startKnockback} from './skillDashes.js';
import type {SkillKey} from './protocol.js';
import type {CombatUnit,GameRoomContext,PlayerEntity} from './types.js';

const P=config.skills.P.params;
const Q=config.skills.Q.params;
const W=config.skills.W.params;
const E=config.skills.E.params;
const R=config.skills.R.params;

function remaining(p:PlayerEntity,key:string):number {
  return p.heroState[key]??0;
}
function countDown(p:PlayerEntity,key:string,dt:number):number {
  return p.heroState[key]=Math.max(0,remaining(p,key)-dt);
}
function activatePassive(p:PlayerEntity):void {
  p.heroState.leePCharges=P.attackCount;
  p.heroState.leePRemaining=P.duration;
}
export function hasLeeQMark(p:PlayerEntity,targetId:string):boolean{return p.joined&&p.alive&&p.championId==='leesin'&&p.heroTarget===targetId&&remaining(p,'leeQRemaining')>0;}
function clearQ(p:PlayerEntity):void {
  p.heroTarget=undefined;
  p.heroState.leeQRemaining=0;
}
function clearE(p:PlayerEntity):void {
  p.heroMarks.clear();
  p.heroState.leeERemaining=0;
}

/** Recasts spend their own energy while preserving the base cooldown begun on first cast. */
function beginRecast(p:PlayerEntity,skill:SkillKey,cost:number,castSeconds=0):boolean {
  if(!p.alive||p.mp<cost)return false;
  p.mp-=cost;
  if(castSeconds>0){
    p.aaWindup=0;p.aaWindupTargetId=null;p.aaEmpoweredSnapshot=false;
    p.castSkill=skill;p.anim='cast';p.animTimer=castSeconds;
  }
  return true;
}
function maxHp(target:CombatUnit):number {
  return target.kind==='player'?target.stats.maxHp:target.maxHp;
}
function canDash(p:PlayerEntity):boolean {
  return p.rootRemaining<=0&&p.ccHardRemaining<=0&&!p.knockback;
}
function firstQ(room:GameRoomContext,p:PlayerEntity,tx:number,ty:number,rank:number):boolean {
  if(!beginCast(p,'Q',Q.mana,Q.cd[rank],Q.castSeconds))return false;
  activatePassive(p);
  const aim=direction(p,tx,ty);
  p.facing=aim.angle;
  const state=p.heroState;
  const damage=Q.damage[rank]+p.stats.bonusAd*Q.bonusAdRatio;
  launchLine(room,p,{
    tx,ty,range:Q.range,radius:Q.corridorRadius,speed:Q.speed,visual:'leesin_q',maxHits:1,
    onHit(target){
      applyDamage(room,p,target,damage,'physical','skill');
      // A projectile from a previous life must never create a recast in a new one.
      if(p.alive&&p.heroState===state&&target.alive){
        p.heroTarget=target.id;
        p.heroState.leeQRemaining=Q.recastWindow;
        room.emitEffect({kind:'text',x:target.x,y:target.y-30,text:'天音标记',color:p.themeColor.light},target.kind==='player'?{subjectId:target.id}:undefined);
      }
    }
  });
  return true;
}
function secondQ(room:GameRoomContext,p:PlayerEntity,rank:number):boolean {
  const target=p.heroTarget?room.getUnit(p.heroTarget):null;
  if(!target?.alive||target.team===p.team||target.kind==='structure'){
    clearQ(p);return false;
  }
  if((target.kind==='player'&&isUntargetable(target))||Math.hypot(target.x-p.x,target.y-p.y)>Q.recastRange+target.radius||!canDash(p))return false;
  if(!beginRecast(p,'Q',Q.recastMana))return false;
  activatePassive(p);
  clearQ(p);
  p.heroState.leeArtDash=1;
  const damage=Q.recastDamage[rank]+p.stats.bonusAd*Q.recastBonusAdRatio;
  dashToTarget(room,p,target,Q.dashSpeed,arrived=>{
    if(!p.alive||!arrived.alive)return;
    const missing=Math.max(0,maxHp(arrived)-arrived.hp)*Q.missingHpRatio;
    const extra=arrived.kind==='minion'?Math.min(Q.minionMissingHpCap,missing):missing;
    applyDamage(room,p,arrived,damage+extra,'physical','skill');
    room.emitEffect({kind:'hero_area',visual:'leesin_q',x:arrived.x,y:arrived.y,radius:arrived.radius+p.radius,color:p.themeColor.light});
  });
  return true;
}
function firstW(room:GameRoomContext,p:PlayerEntity,rank:number,targetId?:string):boolean {
  const target=targetId?room.getUnit(targetId):p;
  if(!target||!target.alive||target.team!==p.team||target.kind==='structure'||(target.kind==='player'&&isUntargetable(target)))return false;
  if(target.id!==p.id&&(Math.hypot(target.x-p.x,target.y-p.y)>W.range+target.radius||!canDash(p)))return false;
  if(!beginCast(p,'W',W.mana,W.cd[rank]))return false;
  activatePassive(p);
  p.heroState.leeWRemaining=W.recastWindow;
  addShield(p,W.shield[rank],W.shieldDuration);
  room.emitEffect({kind:'hero_area',visual:'leesin_w',x:p.x,y:p.y,radius:p.radius,color:p.themeColor.light},{subjectId:p.id});
  if(target.id!==p.id){
    p.heroState.leeArtDash=2;
    dashToTarget(room,p,target,W.dashSpeed,arrived=>{
      if(arrived.kind!=='player'||!arrived.alive)return;
      addShield(arrived,W.shield[rank],W.shieldDuration,undefined,p.id);
      room.emitEffect({kind:'hero_area',visual:'leesin_w',x:arrived.x,y:arrived.y,radius:arrived.radius,color:p.themeColor.light},{subjectId:arrived.id});
    });
    // Generic dashes are predominantly offensive; a ward hop must not order an allied attack.
    p.attackTargetId=null;
  }
  return true;
}
function secondW(p:PlayerEntity,rank:number):boolean {
  if(!beginRecast(p,'W',W.recastMana))return false;
  activatePassive(p);
  p.heroState.leeWRemaining=0;
  p.heroState.leeWLifestealRemaining=W.lifestealDuration;
  p.heroState.leeWLifestealPct=W.lifestealPct[rank];
  return true;
}
function firstE(room:GameRoomContext,p:PlayerEntity,rank:number):boolean {
  if(!beginCast(p,'E',E.mana,E.cd[rank],E.castSeconds))return false;
  activatePassive(p);
  p.heroState.leeArtE=1;
  clearE(p);
  const damage=E.damage[rank]+p.stats.bonusAd*E.bonusAdRatio,life=p.heroState;
  for(const target of enemiesInRadius(room,p,p.x,p.y,E.range)){
    applyDamage(room,p,target,damage,'magic','skill');
    if(target.alive&&p.alive&&p.heroState===life)p.heroMarks.set(target.id,room.time+E.recastWindow);
  }
  if(p.alive&&p.heroState===life&&p.heroMarks.size>0)life.leeERemaining=E.recastWindow;
  room.emitEffect({kind:'hero_area',visual:'leesin_e',x:p.x,y:p.y,radius:E.range,color:p.themeColor.light});
  return true;
}
function secondE(room:GameRoomContext,p:PlayerEntity,rank:number):boolean {
  if(!beginRecast(p,'E',E.recastMana,E.recastCastSeconds))return false;
  p.heroState.leeArtE=2;
  activatePassive(p);
  for(const target of enemiesInRadius(room,p,p.x,p.y,E.recastRange)){
    if((p.heroMarks.get(target.id)??0)>room.time){
      applyCC(room,target,'slow',E.slowDuration,E.slowPct[rank],p.id);
    }
  }
  clearE(p);
  room.emitEffect({kind:'hero_area',visual:'leesin_e',x:p.x,y:p.y,radius:E.recastRange,color:p.themeColor.hex});
  return true;
}
function kick(room:GameRoomContext,p:PlayerEntity,rank:number,targetId?:string):boolean {
  if(p.cooldowns.R>0||p.mp<R.mana)return false;
  // Primary target is a champion, not a soldier or structure.
  if(!targetId||room.getUnit(targetId)?.kind!=='player')return false;
  const target=enemyTarget(room,p,targetId,R.range,'R');
  if(!target||target.kind!=='player'||!beginCast(p,'R',R.mana,R.cd[rank],R.castSeconds))return false;
  activatePassive(p);
  const aim=direction(p,target.x,target.y);
  p.facing=aim.angle;
  const distance=sweepTerrain(room,target.x,target.y,aim.dx,aim.dy,R.knockbackDistance,target.radius);
  const damage=R.damage[rank]+p.stats.bonusAd*R.bonusAdRatio;
  applyDamage(room,p,target,damage,'physical','skill');
  if(!target.alive||!applyCC(room,target,'knockback',Math.max(R.primaryHoldMin,distance/R.knockbackSpeed),0,p.id))return true;
  if(distance<=0)return true;
  startKnockback(room,target,target.x-aim.dx,target.y-aim.dy,distance,false,0,p.id,R.knockbackSpeed);

  // The struck champion is the moving capsule. Resolve the terrain-capped
  // sweep exactly once at impact against current positions, not an infinite ray.
  const x=target.x,y=target.y,x2=x+aim.dx*distance,y2=y+aim.dy*distance;
  const origin={...p,x,y,facing:aim.angle};
  for(const enemy of lineTargets(room,origin,x2,y2,distance,target.radius+R.corridorRadius)){
    if(enemy.kind!=='player'||enemy.id===target.id||!enemy.alive)continue;
    applyDamage(room,p,enemy,R.secondaryDamage[rank]+p.stats.bonusAd*R.secondaryBonusAdRatio,'physical','skill');
    if(enemy.alive)applyCC(room,enemy,'knockup',R.secondaryKnockup,0,p.id);
  }
  room.emitEffect({kind:'hero_line',visual:'leesin_r',x,y,x2,y2,radius:target.radius+R.corridorRadius,color:p.themeColor.light});
  return true;
}

export const leesinKit:HeroKit={
  reset(p){
    clearQ(p);clearE(p);
    p.heroState.leePCharges=0;p.heroState.leePRemaining=0;
    p.heroState.leeWRemaining=0;p.heroState.leeWLifestealRemaining=0;
  },
  tick(room,p,dt){
    if(countDown(p,'leePRemaining',dt)===0)p.heroState.leePCharges=0;
    if(countDown(p,'leeQRemaining',dt)===0||!p.heroTarget||!room.getUnit(p.heroTarget)?.alive)clearQ(p);
    countDown(p,'leeWRemaining',dt);
    countDown(p,'leeWLifestealRemaining',dt);
    for(const [id,expiry] of p.heroMarks){
      if(expiry<=room.time||!room.getUnit(id)?.alive)p.heroMarks.delete(id);
    }
    if(countDown(p,'leeERemaining',dt)===0||p.heroMarks.size===0)clearE(p);
  },
  modifyStats(p,stats){
    if(remaining(p,'leePCharges')>0&&remaining(p,'leePRemaining')>0)stats.as*=1+P.attackSpeedPct;
  },
  passive(p){
    const charges=remaining(p,'leePRemaining')>0?remaining(p,'leePCharges'):0;
    return {cd:0,maxCd:0,active:charges>0,stacks:charges,maxStacks:P.attackCount};
  },
  skillState(p,skill){
    if(skill==='Q'&&p.heroTarget&&remaining(p,'leeQRemaining')>0){
      return {active:true,activeTimer:remaining(p,'leeQRemaining'),activeDuration:Q.recastWindow,cd:0,manaCost:Q.recastMana,
        geometry:{kind:'target',range:Q.recastRange},markedCast:{targetId:p.heroTarget,range:Q.recastRange}};
    }
    if(skill==='W'){
      const recast=remaining(p,'leeWRemaining'),lifesteal=remaining(p,'leeWLifestealRemaining');
      if(recast>0)return {active:true,activeTimer:recast,activeDuration:W.recastWindow,cd:0,manaCost:W.recastMana,geometry:undefined};
      if(lifesteal>0)return {active:true,activeTimer:lifesteal,activeDuration:W.lifestealDuration};
    }
    if(skill==='E'&&remaining(p,'leeERemaining')>0){
      return {active:true,activeTimer:remaining(p,'leeERemaining'),activeDuration:E.recastWindow,cd:0,manaCost:E.recastMana,
        geometry:{kind:'area',range:E.recastRange}};
    }
    return {};
  },
  onAttack(room,p,target){
    if(target.kind==='structure')return;
    const charges=remaining(p,'leePRemaining')>0?remaining(p,'leePCharges'):0;
    const lifesteal=remaining(p,'leeWLifestealRemaining')>0?remaining(p,'leeWLifestealPct'):0;
    const hp=target.hp;
    if(charges<=0&&lifesteal<=0)return;
    return {onHit(hit){
      if(charges>0){
        const refund=charges===P.attackCount?P.firstEnergyRefund:P.secondEnergyRefund;
        p.mp=Math.min(p.stats.maxMp,p.mp+refund);
        p.heroState.leePCharges=Math.max(0,charges-1);
        if(p.heroState.leePCharges===0)p.heroState.leePRemaining=0;
      }
      if(lifesteal>0)applyHeal(room,p,Math.max(0,hp-hit.hp)*lifesteal);
    }};
  },
  cast(room,p,skill,tx,ty,rank,targetId){
    if(skill==='Q')return remaining(p,'leeQRemaining')>0?secondQ(room,p,rank):firstQ(room,p,tx,ty,rank);
    if(skill==='W')return remaining(p,'leeWRemaining')>0?secondW(p,rank):firstW(room,p,rank,targetId);
    if(skill==='E')return remaining(p,'leeERemaining')>0?secondE(room,p,rank):firstE(room,p,rank);
    if(skill==='R')return kick(room,p,rank,targetId);
    return false;
  }
};
