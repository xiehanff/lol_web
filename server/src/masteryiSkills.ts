import {withSkillFollow} from './skillFollow.js';
import {markPositionDiscontinuity} from './positionDiscontinuity.js';
import {clearAsSlows,clearSlows} from './timedEffects.js';
import config from './config/masteryi.json' with {type:'json'};
import {applyDamage,applyAttackBonusDamage,applyHeal,resetBasicAttack} from './combat.js';
import type {HeroKit} from './heroKit.js';
import {beginCast,direction,enemiesInRadius,enemyTarget} from './heroRuntime.js';
import {clampToBridge} from './physics.js';
import type {CombatUnit,GameRoomContext,PlayerEntity} from './types.js';

const P=config.skills.P.params,Q=config.skills.Q.params,W=config.skills.W.params;
const E=config.skills.E.params,R=config.skills.R.params;
const n=(p:PlayerEntity,key:string)=>p.heroState[key]??0;
const down=(p:PlayerEntity,key:string,dt:number)=>p.heroState[key]=Math.max(0,n(p,key)-dt);
const activeQ=(p:PlayerEntity)=>p.alive&&n(p,'yiQ')>0;
const activeW=(p:PlayerEntity)=>p.alive&&n(p,'yiW')>0;
const activeR=(p:PlayerEntity)=>p.alive&&p.ranks.R>0&&n(p,'yiR')>0;
interface AlphaStrike {primary:CombatUnit;targets:CombatUnit[];hits:Map<string,number>;next:number;amount:number;startX:number;startY:number;}
const strikes=new WeakMap<PlayerEntity,AlphaStrike>();

function clearOrders(p:PlayerEntity):void {
  p.moveTarget=null;p.attackMoveTarget=null;p.attackTargetId=null;p.pendingCast=null;
  p.aaWindup=0;p.aaWindupTargetId=null;p.aaEmpoweredSnapshot=false;
}
function stopW(p:PlayerEntity):void {
  p.heroState.yiW=0;p.heroState.yiWHealClock=0;
  if(p.castSkill==='W'&&p.anim==='cast'){p.anim='idle';p.animTimer=0;}
}
function clearSlow(p:PlayerEntity):void {clearSlows(p);clearAsSlows(p);}
function valid(room:GameRoomContext,p:PlayerEntity,t:CombatUnit):boolean {
  return t.alive&&t.team!==p.team&&room.getUnit(t.id)===t&&t.kind!=='structure'&&(t.kind!=='player'||room.isEnemyVisibleToTeam(t,p.team));
}
function finishQ(room:GameRoomContext,p:PlayerEntity,state:AlphaStrike):void {
  const t=state.primary;
  // A removed, killed, hidden or extremely distant target cannot pull Yi across the map.
  if(valid(room,p,t)&&Math.hypot(t.x-state.startX,t.y-state.startY)<=Q.maxReturnRange){
    const aim=direction({x:state.startX,y:state.startY,facing:p.facing},t.x,t.y);
    const gap=p.radius+t.radius;
    const pos=clampToBridge(room,t.x-aim.dx*gap,t.y-aim.dy*gap,p.radius);
    markPositionDiscontinuity(p);p.x=pos.x;p.y=pos.y;p.facing=aim.angle;
  }
  p.heroState.yiQ=0;strikes.delete(p);p.anim='idle';p.animTimer=0;
}
function alphaHit(room:GameRoomContext,p:PlayerEntity,state:AlphaStrike):void {
  const ordered=state.targets;
  let target=ordered[state.next]??state.primary;
  // Prefer unhit surviving targets, then repeat the original or another surviving locked target.
  if(!valid(room,p,target))target=ordered.find(t=>valid(room,p,t)&&!state.hits.has(t.id))??ordered.find(t=>valid(room,p,t))??target;
  state.next++;
  if(!valid(room,p,target)||Math.hypot(target.x-state.startX,target.y-state.startY)>Q.maxReturnRange+Q.bounceRadius)return;
  const hits=state.hits.get(target.id)??0;
  state.hits.set(target.id,hits+1);
  const a=state.amount*(hits>0?Q.repeatDamageRatio:1);
  applyDamage(room,p,target,a,'physical','skill');
  room.emitEffect({kind:'hero_line',visual:'masteryi_q',x:target.x-target.radius,y:target.y+target.radius,x2:target.x+target.radius,y2:target.y-target.radius,radius:target.radius,color:'#bded8a'});
}
function startQ(room:GameRoomContext,p:PlayerEntity,rank:number,targetId?:string):boolean {
  if(p.cooldowns.Q>0||p.mp<Q.mana[rank])return false;
  const target=enemyTarget(room,p,targetId,Q.range,'Q',!activeW(p));
  if(!target||!beginCast(p,'Q',Q.mana[rank],Q.cd[rank],Q.duration))return false;
  // One reset on accepted cast. The untargetable channel gates all ordinary
  // attacks so the timer stays ready until Alpha Strike actually ends.
  resetBasicAttack(p);
  clearOrders(p);
  const nearby=enemiesInRadius(room,p,target.x,target.y,Q.bounceRadius)
    .filter(t=>t.id!==target.id&&valid(room,p,t))
    .sort((a,b)=>Math.hypot(a.x-target.x,a.y-target.y)-Math.hypot(b.x-target.x,b.y-target.y));
  const state:AlphaStrike={primary:target,targets:[target,...nearby.slice(0,Q.hitCount-1)],hits:new Map(),next:0,amount:Q.damage[rank]+p.stats.ad*Q.adRatio,startX:p.x,startY:p.y};
  strikes.set(p,state);p.heroState.yiQ=Q.duration;
  p.facing=direction(p,target.x,target.y).angle;
  alphaHit(room,p,state);
  return true;
}
function tickQ(room:GameRoomContext,p:PlayerEntity,dt:number):void {
  const state=strikes.get(p);if(!state||!activeQ(p))return;
  const old=n(p,'yiQ'),left=Math.max(0,old-dt);
  const elapsed=Q.duration-left;
  const wanted=Math.min(Q.hitCount,Math.floor(elapsed*Q.hitCount/Q.duration+1e-8)+1);
  while(state.next<wanted)alphaHit(room,p,state);
  if(left<=0)finishQ(room,p,state);else p.heroState.yiQ=left;
}
function attackEffects(room:GameRoomContext,p:PlayerEntity,target:CombatUnit,trueDamage:number):void {
  if(!p.alive||target.kind==='structure')return;
  p.cooldowns.Q=Math.max(0,p.cooldowns.Q-Q.attackRefund);
  if(target.alive&&trueDamage>0&&applyAttackBonusDamage(room,p,target,trueDamage,'true')>0){
    room.emitEffect({kind:'hero_area',visual:'masteryi_e',x:target.x,y:target.y,radius:target.radius,color:'#a8ff89'});
  }
}

export const masteryiKit:HeroKit={
  reset(p){strikes.delete(p);p.heroState={};p.heroMarks.clear();p.heroTarget=undefined;},
  tick(room,p,dt){
    if(down(p,'yiPRemaining',dt)<=0)p.heroState.yiP=0;
    down(p,'yiE',dt);down(p,'yiR',dt);
    if(p.ranks.R<=0)p.heroState.yiR=0;
    if(activeR(p))clearSlow(p);
    withSkillFollow(p,'Q',()=>tickQ(room,p,dt));
    if(activeW(p)){
      if(p.ccHardRemaining>0||p.silenceRemaining>0||p.charm||p.knockback)stopW(p);
      else{
        const seconds=Math.min(n(p,'yiW'),dt);
        const remaining=down(p,'yiW',dt);
        let clock=n(p,'yiWHealClock')+seconds;
        // A finite cadence avoids sending 30 floating heal numbers per second.
        while(clock+1e-8>=W.healInterval){
          const missing=Math.max(0,1-p.hp/p.stats.maxHp);
          applyHeal(room,p,W.healPerSecond[p.ranks.W-1]*(1+missing*W.missingHpHealBonus)*W.healInterval);
          clock-=W.healInterval;
        }
        p.heroState.yiWHealClock=Math.max(0,clock);
        if(remaining<=0)stopW(p);
      }
    }
  },
  afterDamage(_room,p){if(!p.alive){strikes.delete(p);p.heroState={};stopW(p);}},
  beforeDamage(_room,p,amount,attacker,sourceTag,dmgType){
    if(!activeW(p)||dmgType==='true')return amount;
    const reduction=W.damageReduction[p.ranks.W-1]*((sourceTag==='turret'||attacker?.kind==='structure')?W.turretReductionRatio:1);
    return amount*(1-reduction);
  },
  modifyStats(p,stats){if(activeR(p)){stats.ms*=1+R.moveSpeedPct[p.ranks.R-1];stats.as*=1+R.attackSpeedPct[p.ranks.R-1];}},
  modifyCCDuration(p,type,duration){return activeR(p)&&(type==='slow'||type==='as_slow')?0:duration;},
  requiresMobility(_p,skill){return skill==='Q';},
  untargetable(p){return activeQ(p);},
  canMove(p){return !activeQ(p)&&!activeW(p);},
  canAttack(p){return !activeQ(p)&&!activeW(p);},
  canReceiveOrders(p){return !activeQ(p);},
  onOrder(p){if(activeW(p))stopW(p);},
  onTakedown(_room,p){
    if(!p.alive||p.ranks.R<=0)return;
    for(const skill of ['Q','W','E'] as const)p.cooldowns[skill]*=1-R.takedownRefundPct;
    if(activeR(p)){p.heroState.yiR=Math.min(R.maxRemaining,n(p,'yiR')+R.takedownExtend);p.heroState.yiRDisplayDuration=Math.max(p.heroState.yiRDisplayDuration??R.duration,p.heroState.yiR);}
  },
  onAttackHit(room,p,target){
    if(!p.alive||target.team===p.team)return;
    // The generic AA pipeline calls this only after real primary damage,
    // including lethal hits. Keep the charge across targets until a second
    // strike actually lands; don't spend it on a corpse or invulnerability.
    const count=Math.min(P.attackCount-1,n(p,'yiP')+1);
    const double=n(p,'yiP')>=P.attackCount-1;
    p.heroState.yiP=count;p.heroState.yiPRemaining=P.duration;
    const second=p.stats.ad*P.secondDamageRatio;
    const trueDamage=n(p,'yiE')>0&&p.ranks.E>0?E.trueDamage[p.ranks.E-1]+p.stats.bonusAd*E.bonusAdRatio:0;
    attackEffects(room,p,target,trueDamage);
    if(double&&p.alive&&target.alive&&applyDamage(room,p,target,second,'physical','aa')>0){
      if(!p.alive)return;
      p.heroState.yiP=0;
      room.emitEffect({kind:'hero_area',visual:'masteryi_p',x:target.x,y:target.y,radius:target.radius,color:'#e4ffb1'});
      attackEffects(room,p,target,trueDamage);
    }
  },
  passive(p){const count=n(p,'yiP');return {cd:0,maxCd:0,active:count>=P.attackCount-1,stacks:count,maxStacks:P.attackCount};},
  skillState(p,skill){
    if(skill==='Q')return {active:activeQ(p),activeTimer:n(p,'yiQ'),activeDuration:Q.duration};
    if(skill==='W')return {active:activeW(p),activeTimer:n(p,'yiW'),activeDuration:W.duration,...(activeW(p)?{cd:0,manaCost:0}:{})};
    if(skill==='E')return {active:n(p,'yiE')>0,activeTimer:n(p,'yiE'),activeDuration:E.duration};
    if(skill==='R')return {active:activeR(p),activeTimer:n(p,'yiR'),activeDuration:p.heroState.yiRDisplayDuration??R.duration};
    return {};
  },
  cast(room,p,skill,tx,ty,rIdx,targetId){
    if(activeQ(p))return false;
    if(activeW(p)){
      if(skill==='W'){stopW(p);return true;}
      // Only a successful new cast should cancel meditation.
      if(p.cooldowns[skill]>0)return false;
    }
    if(skill==='Q'){
      const was=activeW(p);
      if(!startQ(room,p,rIdx,targetId))return false;
      if(was)stopW(p);return true;
    }
    if(skill==='W'){
      if(!beginCast(p,'W',W.mana,W.cd[rIdx],W.duration))return false;
      clearOrders(p);resetBasicAttack(p);p.heroState.yiW=W.duration;p.heroState.yiWHealClock=0;return true;
    }
    if(skill==='E'){
      if(!beginCast(p,'E',E.mana,E.cd[rIdx]))return false;
      if(activeW(p))stopW(p);p.heroState.yiE=E.duration;return true;
    }
    if(skill==='R'){
      if(!beginCast(p,'R',R.mana,R.cd[rIdx]))return false;
      if(activeW(p))stopW(p);p.heroState.yiR=R.duration;p.heroState.yiRDisplayDuration=R.duration;clearSlow(p);return true;
    }
    return false;
  },
};
