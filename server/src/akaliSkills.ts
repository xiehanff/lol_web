import config from './config/akali.json' with {type:'json'};
import {applyCC,applyDamage,applyAttackBonusDamage,computeStats,resetBasicAttack} from './combat.js';
import type {HeroKit} from './heroKit.js';
import {addZone,beginCast,coneTargets,dashToPoint,dashToTarget,direction,enemyTarget,launchLine,lineTargets,removeZone} from './heroRuntime.js';
import {sweepTerrain} from './physics.js';
import type {CombatUnit,GameRoomContext,PlayerEntity} from './types.js';

const P=config.skills.P.params,Q=config.skills.Q.params,W=config.skills.W.params;
const E=config.skills.E.params,R=config.skills.R.params;
const n=(p:PlayerEntity,key:string)=>p.heroState[key]??0;
const down=(p:PlayerEntity,key:string,dt:number)=>p.heroState[key]=Math.max(0,n(p,key)-dt);
const maxHp=(t:CombatUnit)=>t.kind==='player'?t.stats.maxHp:t.maxHp;

function reveal(p:PlayerEntity):void {
  p.invisibleRemaining=0;
  p.heroState.akaliReveal=W.revealDuration;
}
function smokeInside(p:PlayerEntity):boolean {
  return n(p,'akaliW')>0&&Math.hypot(p.x-n(p,'akaliWX'),p.y-n(p,'akaliWY'))<=W.radius;
}
function updateSmoke(room:GameRoomContext,p:PlayerEntity):void {
  if(!smokeInside(p)||n(p,'akaliReveal')>0){p.invisibleRemaining=0;return;}
  const towerReveals=[...room.structures.values()].some(t=>t.alive&&t.team!==p.team&&t.structureType==='turret'&&Math.hypot(t.x-p.x,t.y-p.y)<=t.range+p.radius);
  p.invisibleRemaining=towerReveals?0:W.invisibilityRefresh;
}
function passiveBonusDamage(p:PlayerEntity):number{
  return P.damage+(p.level-1)*P.damagePerLevel+p.stats.bonusAd*P.bonusAdRatio;
}
function armPassive(room:GameRoomContext,p:PlayerEntity):void{
  p.heroState.akaliRing=0;p.heroState.akaliP=P.empowerDuration;p.heroState.akaliSpeed=P.moveSpeedDuration;
  removeZone(room,p,'akali_ring');
  computeStats(p,room);
  room.emitEffect({kind:'hero_area',visual:'akali_p_ready',x:p.x,y:p.y,radius:p.radius+12,color:'#8cefc8'},{subjectId:p.id});
  room.emitEffect({kind:'text',x:p.x,y:p.y-60,text:'潜龙印 · 强化普攻',color:'#a4f6ce'},{subjectId:p.id});
}
function ring(room:GameRoomContext,p:PlayerEntity,target:CombatUnit):void{
  if(!p.alive||n(p,'akaliRing')>0||n(p,'akaliP')>0)return;
  // The mark is centred on the hero that was hit, as opposed to the
  // cast origin. A ranged edge hit may already put Akali outside the ring.
  p.heroState.akaliRing=P.ringDuration;
  p.heroState.akaliRingX=target.x;p.heroState.akaliRingY=target.y;
  if(Math.hypot(p.x-target.x,p.y-target.y)>=P.ringRadius){armPassive(room,p);return;}
  addZone(room,p,{x:target.x,y:target.y,radius:P.ringRadius,duration:P.ringDuration,visual:'akali_ring',cancelWhenOwnerReset:true});
}
function damage(room:GameRoomContext,p:PlayerEntity,t:CombatUnit,amount:number,type:'magic'|'physical'):number {
  const dealt=applyDamage(room,p,t,amount,type,'skill');
  if(dealt>0&&t.kind==='player'&&t.team!==p.team)ring(room,p,t);
  return dealt;
}
function clearMark(p:PlayerEntity):void {p.heroTarget=undefined;p.heroState.akaliE=0;}
function clearR(p:PlayerEntity):void {p.heroState.akaliR=0;p.heroState.akaliRDelay=0;}
function canDash(p:PlayerEntity):boolean {return p.alive&&p.rootRemaining<=0&&p.ccHardRemaining<=0&&!p.knockback&&!p.charm&&!p.dash;}

function firstE(room:GameRoomContext,p:PlayerEntity,tx:number,ty:number,rIdx:number):boolean {
  if(!canDash(p)||!beginCast(p,'E',E.mana,E.cd[rIdx]))return false;
  reveal(p);clearMark(p);
  const aim=direction(p,tx,ty),state=p.heroState;
  const amount=E.damage[rIdx]+p.stats.bonusAd*E.bonusAdRatio;
  launchLine(room,p,{tx,ty,range:E.range,radius:E.corridorRadius,speed:E.missileSpeed,visual:'akali_e',maxHits:1,cancelWhenOwnerReset:true,
    onHit(t){
      if(damage(room,p,t,amount,'magic')<=0||!p.alive||p.heroState!==state||!t.alive)return;
      p.heroTarget=t.id;p.heroState.akaliE=E.recastWindow;
    }});
  // A blocked backward step does not cancel the already-launched projectile.
  const length=sweepTerrain(room,p.x,p.y,-aim.dx,-aim.dy,E.backflipRange,p.radius);
  if(length>.001)dashToPoint(room,p,p.x-aim.dx*length,p.y-aim.dy*length,length,E.dashSpeed,()=>{});
  p.facing=aim.angle;
  return true;
}
function secondE(room:GameRoomContext,p:PlayerEntity,rIdx:number):boolean {
  const t=p.heroTarget?room.getUnit(p.heroTarget):null;
  if(!t?.alive||t.kind==='structure'||t.team===p.team){clearMark(p);return false;}
  if(!canDash(p)||p.mp<E.recastMana||Math.hypot(t.x-p.x,t.y-p.y)>E.recastRange+t.radius||
    (t.kind==='player'&&!room.isEnemyVisibleToTeam(t,p.team)))return false;
  p.mp-=E.recastMana;clearMark(p);reveal(p);
  const amount=E.recastDamage[rIdx]+p.stats.bonusAd*E.recastBonusAdRatio;
  dashToTarget(room,p,t,E.dashSpeed,arrived=>{
    if(p.alive&&arrived.alive)damage(room,p,arrived,amount,'magic');
    room.emitEffect({kind:'hero_area',visual:'akali_e',x:p.x,y:p.y,radius:p.radius+arrived.radius,color:'#82ddc8'});
  });
  return true;
}
/** A collision sweep covers only the distance actually traveled this tick. */
function dashContacts(room:GameRoomContext,p:PlayerEntity,fromX:number,fromY:number,toX:number,toY:number,radius:number):CombatUnit[]{
  const traveled=Math.hypot(toX-fromX,toY-fromY);
  if(traveled<=.001)return [];
  return lineTargets(room,{...p,x:fromX,y:fromY},toX,toY,traveled,radius);
}
function firstR(room:GameRoomContext,p:PlayerEntity,rIdx:number,targetId?:string):boolean {
  if(!canDash(p)||p.cooldowns.R>0||!targetId||room.getUnit(targetId)?.kind!=='player')return false;
  const t=enemyTarget(room,p,targetId,R.range,'R');
  if(!t||!beginCast(p,'R',R.mana,R.cd[rIdx]))return false;
  reveal(p);p.heroState.akaliR=R.recastWindow;p.heroState.akaliRDelay=R.recastDelay;
  const amount=R.damage[rIdx]+p.stats.bonusAd*R.bonusAdRatio;
  const aim=direction(p,t.x,t.y),startX=p.x,startY=p.y;
  // The advertised range validates the locked target. Add both hulls and a
  // small landing gap to aim beyond its cast-time center, not stop at contact.
  const overrun=p.radius+t.radius+R.passThroughMargin;
  const distance=Math.hypot(t.x-startX,t.y-startY)+overrun;
  const endX=startX+aim.dx*distance,endY=startY+aim.dy*distance;
  let hit=false;
  dashToPoint(room,p,endX,endY,distance,R.dashSpeed,()=>{
    if(p.alive)room.emitEffect({kind:'hero_line',visual:'akali_r',x:startX,y:startY,x2:p.x,y2:p.y,radius:p.radius,color:'#82ddc8'});
  },(x,y,toX,toY)=>{
    if(!p.alive||hit||!t.alive||room.getUnit(t.id)!==t||t.team===p.team)return;
    if(dashContacts(room,p,x,y,toX,toY,p.radius).includes(t)){
      hit=true;
      damage(room,p,t,amount,'physical');
    }
  });
  return true;
}
function secondR(room:GameRoomContext,p:PlayerEntity,tx:number,ty:number,rIdx:number):boolean {
  if(!canDash(p)||n(p,'akaliRDelay')>0)return false;
  const aim=direction(p,tx,ty),startX=p.x,startY=p.y;
  const requested=Math.min(R.recastRange,Math.hypot(tx-startX,ty-startY));
  const actual=sweepTerrain(room,startX,startY,aim.dx,aim.dy,requested,p.radius);
  if(actual<=.001)return false;
  const amount=R.recastDamage[rIdx]+p.stats.bonusAd*R.recastBonusAdRatio;
  const hits=new Set<string>();
  if(!dashToPoint(room,p,tx,ty,R.recastRange,R.recastSpeed,()=>{
    if(!p.alive)return;
    if(Math.hypot(p.x-startX,p.y-startY)<=.001)return;
    room.emitEffect({kind:'hero_line',visual:'akali_r',x:startX,y:startY,x2:p.x,y2:p.y,radius:R.corridorRadius,color:'#82ddc8'});
  },(x,y,toX,toY)=>{
    if(!p.alive)return;
    for(const t of dashContacts(room,p,x,y,toX,toY,R.corridorRadius)){
      if(!p.alive)break;
      if(!t.alive||hits.has(t.id))continue;
      const missing=Math.max(0,1-t.hp/maxHp(t));
      hits.add(t.id);
      damage(room,p,t,amount*(1+R.missingHpMaxBonus*Math.min(1,missing/R.missingHpThreshold)),'magic');
    }
  }))return false;
  clearR(p);reveal(p);return true;
}

export const akaliKit:HeroKit={
  reset(p){p.heroState={};p.heroMarks.clear();p.heroTarget=undefined;p.invisibleRemaining=0;},
  tick(room,p,dt){
    const hadRing=n(p,'akaliRing')>0;
    down(p,'akaliRing',dt);down(p,'akaliP',dt);down(p,'akaliSpeed',dt);
    if(hadRing&&n(p,'akaliRing')>0&&Math.hypot(p.x-n(p,'akaliRingX'),p.y-n(p,'akaliRingY'))>=P.ringRadius){
      armPassive(room,p);
    }else if(hadRing&&n(p,'akaliRing')<=0)removeZone(room,p,'akali_ring');
    p.heroState.akaliOutChase=0;
    if(n(p,'akaliRing')>0&&!p.moveTarget&&p.attackTargetId){
      const chase=room.getUnit(p.attackTargetId);
      if(chase?.alive&&Math.hypot(chase.x-p.x,chase.y-p.y)>p.stats.range+chase.radius){
        const dx=p.x-n(p,'akaliRingX'),dy=p.y-n(p,'akaliRingY');
        if(Math.hypot(dx,dy)<1||(chase.x-p.x)*dx+(chase.y-p.y)*dy>0)p.heroState.akaliOutChase=1;
      }
    }
    down(p,'akaliW',dt);down(p,'akaliReveal',dt);updateSmoke(room,p);
    if(down(p,'akaliE',dt)<=0||!room.getUnit(p.heroTarget??'')?.alive)clearMark(p);
    if(down(p,'akaliR',dt)<=0)clearR(p);else down(p,'akaliRDelay',dt);
  },
  afterDamage(room,p){if(!p.alive){p.invisibleRemaining=0;removeZone(room,p,'akali_smoke');removeZone(room,p,'akali_ring');p.heroState={};clearMark(p);}},
  modifyStats(p,stats){
    if(n(p,'akaliP')>0)stats.range+=P.bonusRange;
    const centreX=n(p,'akaliRingX'),centreY=n(p,'akaliRingY'),dx=p.x-centreX,dy=p.y-centreY;
    const movingOut=n(p,'akaliRing')>0&&(n(p,'akaliOutChase')>0||(!!p.moveTarget&&
      (Math.hypot(dx,dy)<1||(p.moveTarget.x-p.x)*dx+(p.moveTarget.y-p.y)*dy>0)));
    if(n(p,'akaliSpeed')>0||movingOut)stats.ms*=1+P.moveSpeedPct;
    if(smokeInside(p)&&p.ranks.W>0)stats.ms*=1+W.moveSpeedPct[p.ranks.W-1];
  },
  onAttack(room,p,target){
    reveal(p);
    if(n(p,'akaliP')<=0||target.kind==='structure')return;
    const amount=passiveBonusDamage(p);
    p.heroState.akaliP=0;computeStats(p,room);
    return {onHit(t){
      if(!t.alive)return;
      const dealt=applyAttackBonusDamage(room,p,t,amount,'magic');
      if(dealt>0){
        room.emitEffect({kind:'hero_area',visual:'akali_p_hit',x:t.x,y:t.y,radius:t.radius+12,color:'#82f2ba'},{subjectId:p.id});
        room.emitEffect({kind:'text',x:t.x,y:t.y-52,text:'潜龙印 +'+Math.round(dealt),color:'#a4f6ce'},{subjectId:p.id});
      }
    }};
  },
  passive(p){
    const armed=p.alive&&n(p,'akaliP')>0,waiting=p.alive&&n(p,'akaliRing')>0;
    return {cd:0,maxCd:0,active:armed,stacks:armed?2:waiting?1:0,maxStacks:2,
      ...(armed||waiting?{timer:armed?n(p,'akaliP'):n(p,'akaliRing'),bonusDamage:passiveBonusDamage(p),bonusRange:P.bonusRange}:{})};
  },
  requiresMobility(p,skill){return skill==='E'||skill==='R';},
  skillState(p,skill){
    if(skill==='W')return {active:n(p,'akaliW')>0,activeTimer:n(p,'akaliW'),activeDuration:p.heroState.akaliWDuration??W.duration[Math.max(0,p.ranks.W-1)]};
    if(skill==='E'&&n(p,'akaliE')>0&&p.heroTarget)return {active:true,activeTimer:n(p,'akaliE'),activeDuration:E.recastWindow,cd:0,manaCost:E.recastMana,geometry:{kind:'target',range:E.recastRange},markedCast:{targetId:p.heroTarget,range:E.recastRange}};
    if(skill==='R'&&n(p,'akaliR')>0)return {active:true,activeTimer:n(p,'akaliR'),activeDuration:R.recastWindow,cd:n(p,'akaliRDelay'),waitingConsume:true,manaCost:0,charges:1,maxCharges:2,geometry:{kind:'dash',range:R.recastRange,corridorRadius:R.corridorRadius}};
    return {};
  },
  cast(room,p,skill,tx,ty,rIdx,targetId){
    if(skill==='Q'){
      if(!beginCast(p,'Q',Q.mana[rIdx],Q.cd[rIdx],Q.castSeconds))return false;
      resetBasicAttack(p);
      reveal(p);const aim=direction(p,tx,ty),half=Q.coneHalfAngleDeg*Math.PI/180;p.facing=aim.angle;
      const amount=Q.damage[rIdx]+p.stats.ad*Q.adRatio;
      for(const t of coneTargets(room,p,tx,ty,Q.range,half)){
        if(damage(room,p,t,amount,'magic')>0&&Math.hypot(t.x-p.x,t.y-p.y)>=Q.range*Q.edgeRatio)applyCC(room,t,'slow',Q.slowDuration,Q.slowPct,p.id);
      }
      room.emitEffect({kind:'hero_cone',visual:'akali_q',x:p.x,y:p.y,angle:aim.angle,halfAngle:half,radius:Q.range,color:'#82ddc8'});return true;
    }
    if(skill==='W'){
      if(!beginCast(p,'W',W.mana,W.cd[rIdx]))return false;
      const state=p.heroState;removeZone(room,p,'akali_smoke');state.akaliW=W.duration[rIdx];state.akaliWDuration=W.duration[rIdx];state.akaliWX=p.x;state.akaliWY=p.y;
      p.mp=Math.min(p.stats.maxMp,p.mp+W.energyRestore);
      addZone(room,p,{x:p.x,y:p.y,radius:W.radius,duration:W.duration[rIdx],visual:'akali_smoke',cancelWhenOwnerReset:true});
      updateSmoke(room,p);return true;
    }
    if(skill==='E')return n(p,'akaliE')>0?secondE(room,p,rIdx):firstE(room,p,tx,ty,rIdx);
    if(skill==='R')return n(p,'akaliR')>0?secondR(room,p,tx,ty,rIdx):firstR(room,p,rIdx,targetId);
    return false;
  },
};
