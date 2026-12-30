import {withSkillFollow} from './skillFollow.js';
import config from './config/xinzhao.json' with {type:'json'};
import {applyCC,applyDamage,applyHeal,resetBasicAttack} from './combat.js';
import type {HeroKit} from './heroKit.js';
import {beginCast,coneTargets,dashToTarget,direction,enemiesInRadius,enemyTarget,lineTargets} from './heroRuntime.js';
import {targetedCastRange} from './skillRules.js';
import {startKnockback} from './skillDashes.js';
import type {CombatUnit,GameRoomContext,PlayerEntity} from './types.js';

const P=config.skills.P.params;
const Q=config.skills.Q.params;
const W=config.skills.W.params;
const E=config.skills.E.params;
const R=config.skills.R.params;

function challenge(p:PlayerEntity,target:CombatUnit,duration:number):void {
  if(target.kind!=='player'||!target.alive)return;
  p.heroTarget=target.id;
  p.heroState.challengeRemaining=duration;
}

function clearQ(p:PlayerEntity):void {
  p.heroState.qCharges=0;
  p.heroState.qRemaining=0;
}

function setTimerDown(p:PlayerEntity,key:string,dt:number):number {
  const value=Math.max(0,(p.heroState[key]??0)-dt);
  p.heroState[key]=value;
  return value;
}

function setAsBuff(p:PlayerEntity,rIdx:number):void {
  p.heroState.eAsRemaining=E.asDuration;
  p.heroState.eAsPct=E.asBonusPct[rIdx];
}

function circleEffect(room:GameRoomContext,p:PlayerEntity,x:number,y:number,radius:number,visual:string):void {
  room.emitEffect({kind:'hero_area',visual,x,y,radius,color:p.themeColor.light});
}

// The second hit uses the locked origin/direction and the targets' current positions.
function finishThrust(room:GameRoomContext,p:PlayerEntity):void{
  const {wX:x,wY:y,wX2:x2,wY2:y2,wDamage:damage}=p.heroState;
  const origin={...p,x,y};
  let challenged=false;
  for(const enemy of lineTargets(room,origin,x2,y2,W.range,W.corridorRadius)){
    if(!enemy.alive)continue;
    applyDamage(room,p,enemy,damage,'physical','skill');
    if(!enemy.alive)continue;
    applyCC(room,enemy,'slow',W.slowDuration,W.slowPct,p.id);
    if(enemy.kind==='player'&&!challenged){
      challenge(p,enemy,W.challengeDuration);
      p.heroMarks.clear();
      p.heroMarks.set(enemy.id,room.time+W.challengeDuration);
      challenged=true;
    }
  }
  room.emitEffect({kind:'hero_line',visual:'xinzhao_w',x,y,x2,y2,radius:W.corridorRadius,color:p.themeColor.hex});
}

export const xinzhaoKit:HeroKit={
  reset(p){
    p.heroState={};
    p.heroTarget=undefined;
  },
  tick(room,p,dt){
    for(const [id,expiry] of p.heroMarks){
      if(expiry<=room.time||!room.getUnit(id)?.alive)p.heroMarks.delete(id);
    }
    const due=p.heroState.wThrustAt??0;
    if(due>0){
      if(p.ccHardRemaining>0||p.knockback||p.silenceRemaining>0||p.charm){
        p.heroState.wThrustAt=0;
      }else if(room.time>=due){
        p.heroState.wThrustAt=0;
        withSkillFollow(p,'W',()=>finishThrust(room,p));
      }
    }
    if(setTimerDown(p,'passiveRemaining',dt)===0)p.heroState.passiveStacks=0;
    if(setTimerDown(p,'qRemaining',dt)===0)clearQ(p);
    if(setTimerDown(p,'challengeRemaining',dt)===0)p.heroTarget=undefined;
    if(setTimerDown(p,'eAsRemaining',dt)===0)p.heroState.eAsPct=0;
    setTimerDown(p,'rRemaining',dt);
  },
  modifyStats(p,stats){
    if((p.heroState.eAsRemaining??0)>0){
      stats.as*=1+(p.heroState.eAsPct??0);
    }
  },
  passive(p){
    const stacks=p.heroState.passiveStacks??0;
    return {cd:0,maxCd:0,active:stacks===P.stackCount-1,stacks,maxStacks:P.stackCount};
  },
  skillState(p,skill){
    if(skill==='W')return {active:(p.heroState.wThrustAt??0)>0};
    if(skill==='Q'){
      const charges=p.heroState.qCharges??0;
      return {active:charges>0,activeTimer:p.heroState.qRemaining??0,activeDuration:Q.duration,charges,maxCharges:Q.attackCount};
    }
    if(skill==='E'){
      const activeTimer=p.heroState.eAsRemaining??0;
      return {active:activeTimer>0,activeTimer,activeDuration:E.asDuration};
    }
    if(skill==='R'){
      const activeTimer=p.heroState.rRemaining??0;
      return {active:activeTimer>0,activeTimer,activeDuration:R.duration};
    }
    return {};
  },
  onAttack(room,p,target){
    p.heroState.qOtherRefundReady=0;
    // Structures do not consume or grant empowered strike stacks.
    if(target.kind==='structure')return;
    const pStacks=(p.heroState.passiveStacks??0)+1;
    const pProc=pStacks>=P.stackCount;
    const qCharges=p.heroState.qCharges??0;
    const qActive=qCharges>0&&p.ranks.Q>0;
    const qProc=qActive&&qCharges===1;
    // The generic melee pipeline calls onAttackHit only for positive damage.
    // Keep whether this specific strike was empowered, even if it consumes the third charge.
    p.heroState.qOtherRefundReady=qActive?1:0;
    const damage=p.stats.ad+
      (pProc?p.stats.ad*P.bonusAdRatio:0)+
      (qActive?Q.bonusDmg[p.ranks.Q-1]+p.stats.bonusAd*Q.bonusAdRatio:0);
    return {
      damage,
      onHit(hit){
        p.heroState.passiveStacks=pProc?0:pStacks;
        p.heroState.passiveRemaining=pProc?0:P.stackDuration;
        if(pProc){
          applyHeal(room,p,P.healBase+p.level*P.healPerLevel+p.stats.ad*P.healAdRatio);
          circleEffect(room,p,p.x,p.y,p.radius+8,'xinzhao_p');
        }
        if(qActive){
          p.heroState.qCharges=qCharges-1;
          if(qProc){
            clearQ(p);
            if(hit.alive)applyCC(room,hit,'knockup',Q.knockupDuration,0,p.id);
          }
          room.emitEffect({kind:'hero_line',visual:'xinzhao_q',x:p.x,y:p.y,x2:hit.x,y2:hit.y,radius:8,color:p.themeColor.light});
        }
        challenge(p,hit,P.challengeDuration);
      }
    };
  },
  onAttackHit(_room,p,target){
    const empowered=(p.heroState.qOtherRefundReady??0)>0;
    p.heroState.qOtherRefundReady=0;
    if(!p.alive||target.kind!=='player'||target.team===p.team||p.ranks.Q<=0)return;
    p.cooldowns.Q=Math.max(0,p.cooldowns.Q-Q.attackCooldownRefund);
    if(empowered){
      p.cooldowns.W=Math.max(0,p.cooldowns.W-Q.otherCooldownRefund);
      p.cooldowns.E=Math.max(0,p.cooldowns.E-Q.otherCooldownRefund);
    }
  },
  beforeDamage(_room,p,amount,attacker,_sourceTag){
    if((p.heroState.rRemaining??0)<=0||!attacker||attacker.kind==='structure'||attacker.team===p.team)return amount;
    return Math.hypot(attacker.x-p.x,attacker.y-p.y)>R.range+attacker.radius?0:amount;
  },
  cast(room,p,skill,tx,ty,rIdx,targetId){
    if((p.heroState.wThrustAt??0)>0)return false;
    if(skill==='Q'){
      if(!beginCast(p,'Q',Q.mana,Q.cd[rIdx]))return false;
      resetBasicAttack(p);
      p.heroState.qCharges=Q.attackCount;
      p.heroState.qRemaining=Q.duration;
      return true;
    }
    if(skill==='W'){
      if(!beginCast(p,'W',W.mana[rIdx],W.cd[rIdx],W.castSeconds))return false;
      const aim=direction(p,tx,ty);
      p.facing=aim.angle;
      const slashDamage=W.slashDmg[rIdx]+p.stats.ad*W.slashAdRatio;
      const thrustDamage=W.thrustDmg[rIdx]+p.stats.ad*W.thrustAdRatio;
      const half=W.coneHalfAngleDeg*Math.PI/180;
      const victims=coneTargets(room,p,tx,ty,W.slashRange,half);
      room.emitEffect({kind:'hero_cone',visual:'xinzhao_w',x:p.x,y:p.y,angle:aim.angle,halfAngle:half,radius:W.slashRange,color:p.themeColor.light});
      for(const enemy of victims)if(enemy.alive)applyDamage(room,p,enemy,slashDamage,'physical','skill');
      const x=p.x,y=p.y,x2=x+aim.dx*W.range,y2=y+aim.dy*W.range;
      p.heroState.wThrustAt=room.time+W.thrustDelay;
      p.heroState.wX=x;p.heroState.wY=y;p.heroState.wX2=x2;p.heroState.wY2=y2;
      p.heroState.wDamage=thrustDamage;
      room.emitEffect({kind:'hero_line',visual:'xinzhao_w',x,y,x2,y2,radius:W.corridorRadius,color:'#ffd893',duration:W.thrustDelay,telegraph:true});
      return true;
    }
    if(skill==='E'){
      if(p.cooldowns.E>0||p.mp<E.mana)return false;
      const target=enemyTarget(room,p,targetId,targetedCastRange(p,'E',targetId,room.time),'E');
      if(!target)return false;
      if(!beginCast(p,'E',E.mana,E.cd[rIdx]))return false;
      dashToTarget(room,p,target,E.speed,(arrived)=>{
        // Terrain-blocked or cancelled dashes must never deal damage at distance.
        if(!p.alive)return;
        challenge(p,arrived,E.challengeDuration);
        setAsBuff(p,rIdx);
        circleEffect(room,p,arrived.x,arrived.y,E.radius,'xinzhao_e');
        for(const enemy of enemiesInRadius(room,p,arrived.x,arrived.y,E.radius)){
          if(!enemy.alive)continue;
          applyDamage(room,p,enemy,E.damage[rIdx],'magic','skill');
          if(enemy.alive)applyCC(room,enemy,'slow',E.slowDuration,E.slowPct,p.id);
        }
      });
      return true;
    }
    if(skill==='R'){
      if(!beginCast(p,'R',R.mana,R.cd[rIdx],R.castSeconds))return false;
      p.heroState.rRemaining=R.duration;
      circleEffect(room,p,p.x,p.y,R.range,'xinzhao_r');
      const challenged=(p.heroState.challengeRemaining??0)>0?p.heroTarget:undefined;
      for(const enemy of enemiesInRadius(room,p,p.x,p.y,R.range)){
        if(!enemy.alive)continue;
        const damage=R.damage[rIdx]+p.stats.bonusAd*R.bonusAdRatio+enemy.hp*R.currentHpRatio;
        applyDamage(room,p,enemy,damage,'physical','skill');
        if(enemy.alive&&enemy.id!==challenged){
          if(applyCC(room,enemy,'knockback',R.knockbackDistance/R.knockbackSpeed,0,p.id)){
            startKnockback(room,enemy,p.x,p.y,R.knockbackDistance,false,0,p.id,R.knockbackSpeed);
          }
        }
      }
      return true;
    }
    return false;
  }
};
