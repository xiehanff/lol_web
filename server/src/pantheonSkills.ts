import {markPositionDiscontinuity} from './positionDiscontinuity.js';
import hero from './config/pantheon.json' with {type:'json'};
import {applyCC,applyDamage} from './combat.js';
import {addZone,beginCast,coneTargets,dashToTarget,direction,enemiesInRadius,enemyTarget,launchLine,lineTargets,removeZone} from './heroRuntime.js';
import {clampAerialLanding,clampToBridge} from './physics.js';
import {cancelFollow,withSkillFollow} from './skillFollow.js';
import {executeCast} from './skillCasts.js';
import type {HeroKit} from './heroKit.js';
import type {GameRoomContext,PlayerEntity,CombatUnit} from './types.js';

const {P:{params:P},Q:{params:Q},W:{params:W},E:{params:E},R:{params:R}}=hero.skills;
const state=(p:PlayerEntity,key:string):number=>p.heroState[key]??0;
const fade=(n:number,dt:number):number=>Math.max(0,n-dt);
const toRad=(degrees:number):number=>degrees*Math.PI/180;

function addStacks(p:PlayerEntity,count=1):void{
  if(p.alive)p.heroState.mortalWill=Math.min(P.maxStacks,state(p,'mortalWill')+count);
}
function useStacks(p:PlayerEntity):boolean{
  const ready=state(p,'mortalWill')>=P.maxStacks;
  if(ready)p.heroState.mortalWill=0;
  else addStacks(p);
  return ready;
}
function cancelWindup(p:PlayerEntity):void{
  p.aaWindup=0;p.aaWindupTargetId=null;p.aaEmpoweredSnapshot=false;
  if(p.anim==='attack'){p.anim='idle';p.animTimer=0;}
}
export function isPantheonQCharging(p:PlayerEntity):boolean{
  return p.alive&&p.championId==='pantheon'&&state(p,'spearCharging')>0;
}
function spearRatio(p:PlayerEntity):number{
  return Math.max(0,Math.min(1,(state(p,'spearElapsed')-Q.tapThreshold)/(Q.chargeSeconds-Q.tapThreshold)));
}
function spearRange(p:PlayerEntity):number{
  return Q.range+(Q.maxRange-Q.range)*spearRatio(p);
}
function chargeInterrupted(p:PlayerEntity):boolean{
  return p.ccHardRemaining>0||p.silenceRemaining>0||!!p.charm||!!p.knockback||!!p.dash;
}
function clearSpearCharge(p:PlayerEntity):void{
  p.heroState.spearCharging=0;p.heroState.spearElapsed=0;p.heroState.spearOrderChanged=0;
  delete p.heroState.spearAimX;delete p.heroState.spearAimY;
  if(p.anim==='cast'&&p.castSkill==='Q'){p.anim='idle';p.animTimer=0;}
}
function spearAimAngle(p:PlayerEntity):number{
  const ax=p.heroState.spearAimX,ay=p.heroState.spearAimY;
  if(ax!==undefined&&ay!==undefined&&Math.hypot(ax-p.x,ay-p.y)>1e-6){
    p.heroState.spearAngle=Math.atan2(ay-p.y,ax-p.x);
  }
  return state(p,'spearAngle');
}
export function startPantheonQ(room:GameRoomContext,p:PlayerEntity,tx:number,ty:number):boolean{
  if(!p.joined||!p.alive||p.championId!=='pantheon'||room.matchState==='ended'||p.ranks.Q<=0||
      !Number.isFinite(tx)||!Number.isFinite(ty)||isPantheonQCharging(p)||chargeInterrupted(p)||
      p.cooldowns.Q>0||p.mp<Q.mana||state(p,'starfallRemaining')>0||state(p,'shieldRemaining')>0)return false;
  cancelFollow(p);cancelWindup(p);
  const walking=!p.attackTargetId&&!p.pendingCast?p.moveTarget:null;
  p.moveTarget=walking;p.attackMoveTarget=null;p.attackTargetId=null;p.pendingCast=null;p.resumeAttackOnlyInRange=false;
  p.heroState.spearCharging=1;p.heroState.spearElapsed=0;p.heroState.spearOrderChanged=walking?1:0;
  p.heroState.spearRank=p.ranks.Q-1;p.heroState.spearAimX=tx;p.heroState.spearAimY=ty;
  p.heroState.spearAngle=direction(p,tx,ty).angle;
  p.facing=p.heroState.spearAngle;p.anim='cast';p.castSkill='Q';p.animTimer=Q.maxHoldSeconds;
  return true;
}
export function aimPantheonQ(p:PlayerEntity,tx:number,ty:number):void{
  if(!isPantheonQCharging(p)||!Number.isFinite(tx)||!Number.isFinite(ty))return;
  p.heroState.spearAimX=tx;p.heroState.spearAimY=ty;
  p.heroState.spearAngle=direction(p,tx,ty).angle;p.facing=p.heroState.spearAngle;
}
function strikeQ(room:GameRoomContext,p:PlayerEntity,tx:number,ty:number,rank:number,range:number,thrown:boolean):boolean{
  if(!beginCast(p,'Q',Q.mana,Q.cd[rank],Q.castSeconds))return false;
  const empowered=useStacks(p),d=direction(p,tx,ty);
  p.facing=d.angle;
  const damage=Q.damage[rank]+p.stats.bonusAd*Q.bonusAdRatio+(empowered?Q.empoweredBonus[rank]+p.stats.bonusAd*Q.empoweredRatio:0);
  const hit=(t:CombatUnit)=>{
    const low=t.kind==='player'&&t.hp<=t.stats.maxHp*Q.executeThreshold;
    applyDamage(room,p,t,damage*(low?1+Q.executeBonusPct:1),'physical','skill');
  };
  if(thrown){
    launchLine(room,p,{tx,ty,range,radius:Q.corridorRadius,speed:Q.projectileSpeed,visual:'pantheon_q_throw',
      cancelWhenOwnerReset:true,onHit:hit});
  }else{
    for(const t of lineTargets(room,p,tx,ty,range,Q.corridorRadius))hit(t);
    room.emitEffect({kind:'hero_line',visual:'pantheon_q',angle:d.angle,x:p.x,y:p.y,x2:p.x+d.dx*range,y2:p.y+d.dy*range,radius:Q.corridorRadius,color:empowered?'#fde68a':p.themeColor.light});
  }
  return true;
}
export function releasePantheonQ(room:GameRoomContext,p:PlayerEntity,tx:number,ty:number):boolean{
  if(!isPantheonQCharging(p)||room.matchState==='ended'||!Number.isFinite(tx)||!Number.isFinite(ty))return false;
  if(chargeInterrupted(p)){clearSpearCharge(p);return false;}
  aimPantheonQ(p,tx,ty);
  const moved=state(p,'spearOrderChanged')>0;
  const rank=state(p,'spearRank'),range=spearRange(p),thrown=state(p,'spearElapsed')>Q.tapThreshold+1e-9;
  clearSpearCharge(p);
  const ok=strikeQ(room,p,tx,ty,rank,range,thrown);
  if(ok&&moved)cancelFollow(p);
  return ok;
}

function eTargets(room:GameRoomContext,p:PlayerEntity):CombatUnit[]{
  const angle=state(p,'shieldAngle');
  return coneTargets(room,p,p.x+Math.cos(angle),p.y+Math.sin(angle),E.range,toRad(E.coneHalfAngleDeg));
}
function eHit(room:GameRoomContext,p:PlayerEntity,final:boolean):void{
  const rank=state(p,'shieldRank');
  const damage=final?E.endDamage[rank]+p.stats.bonusAd*E.endAdRatio:E.tickDamage[rank]+p.stats.bonusAd*E.tickAdRatio;
  for(const t of eTargets(room,p))applyDamage(room,p,t,damage,'physical','skill');
  room.emitEffect({kind:'hero_cone',visual:'pantheon_e',x:p.x,y:p.y,angle:state(p,'shieldAngle'),halfAngle:toRad(E.coneHalfAngleDeg),radius:E.range,color:final?'#fde68a':p.themeColor.light});
}
function endE(room:GameRoomContext,p:PlayerEntity,resolve:boolean):void{
  p.heroState.shieldRemaining=0;
  p.heroState.shieldTick=0;
  p.heroState.shieldNext=0;
  if(resolve&&p.alive){
    eHit(room,p,true);
    if(state(p,'shieldEmpowered')>0)p.heroState.shieldHaste=E.empoweredHasteDuration;
  }
  p.heroState.shieldEmpowered=0;
}
function endR(room:GameRoomContext,p:PlayerEntity,land:boolean):void{
  p.heroState.starfallRemaining=0;
  removeZone(room,p,'pantheon_r');
  if(p.anim==='cast'&&p.castSkill==='R'){p.anim='idle';p.animTimer=0;}
  if(!land||!p.alive)return;
  const point=clampToBridge(room,state(p,'starfallX'),state(p,'starfallY'),p.radius);
  markPositionDiscontinuity(p);p.x=point.x;p.y=point.y;
  p.moveTarget=null;p.attackMoveTarget=null;p.attackTargetId=null;p.pendingCast=null;
  p.heroState.mortalWill=P.maxStacks;
  const rank=state(p,'starfallRank');
  for(const t of enemiesInRadius(room,p,p.x,p.y,R.radius)){
    applyDamage(room,p,t,R.damage[rank]+p.stats.bonusAd*R.bonusAdRatio,'physical','skill');
    if(t.alive)applyCC(room,t,'slow',R.slowDuration,R.slowPct,p.id);
  }
  room.emitEffect({kind:'hero_area',visual:'pantheon_r',x:p.x,y:p.y,radius:R.radius,color:'#fbbf24'});
}

export const pantheonKit:HeroKit={
  cast(room,p,skill,tx,ty,rank,targetId){
    if(isPantheonQCharging(p))return skill==='Q'&&releasePantheonQ(room,p,tx,ty);
    if(state(p,'starfallRemaining')>0)return false;
    if(state(p,'shieldRemaining')>0){
      if(skill!=='E'||E.duration-state(p,'shieldRemaining')+1e-9<E.recastAfter)return false;
      endE(room,p,true);return true;
    }
    switch(skill){
      case 'Q':return strikeQ(room,p,tx,ty,rank,Q.range,false);
      case 'W':{
        if(p.rootRemaining>0||p.knockback||p.cooldowns.W>0||p.mp<W.mana)return false;
        const target=enemyTarget(room,p,targetId,W.range,'W');
        if(!target||!beginCast(p,skill,W.mana,W.cd[rank]))return false;
        const empowered=useStacks(p);
        dashToTarget(room,p,target,W.dashSpeed,arrived=>{
          if(!p.alive||!arrived.alive)return;
          applyDamage(room,p,arrived,W.damage[rank]+p.stats.bonusAd*W.bonusAdRatio,'physical','skill');
          if(arrived.alive)applyCC(room,arrived,'stun',W.stunDuration,0,p.id);
          if(empowered)p.heroState.tripleRemaining=W.empowerDuration;
          room.emitEffect({kind:'hero_area',visual:'pantheon_w',x:arrived.x,y:arrived.y,radius:arrived.radius+p.radius,color:'#fcd34d'});
        });
        return true;
      }
      case 'E':{
        if(!beginCast(p,skill,E.mana,E.cd[rank]))return false;
        cancelWindup(p);
        p.heroState.shieldRemaining=E.duration;
        p.heroState.shieldEmpowered=useStacks(p)?1:0;
        p.heroState.shieldRank=rank;
        p.heroState.shieldAngle=direction(p,tx,ty).angle;
        p.heroState.shieldTick=0;
        p.heroState.shieldNext=E.duration/E.tickCount/2;
        p.facing=p.heroState.shieldAngle;
        return true;
      }
      case 'R':{
        if(p.rootRemaining>0||p.knockback||!beginCast(p,skill,R.mana,R.cd[rank],R.windup))return false;
        const point=clampAerialLanding(room,p.x,p.y,tx,ty,R.range,p.radius);
        p.moveTarget=null;p.attackMoveTarget=null;p.attackTargetId=null;p.pendingCast=null;
        p.heroState.starfallRemaining=R.windup;
        p.heroState.starfallX=point.x;p.heroState.starfallY=point.y;p.heroState.starfallRank=rank;
        p.facing=direction(p,point.x,point.y).angle;
        addZone(room,p,{...point,radius:R.radius,duration:R.windup,visual:'pantheon_r',cancelWhenOwnerReset:true});
        return true;
      }
      default:return false;
    }
  },
  tick(room,p,dt){
    p.heroState.tripleRemaining=fade(state(p,'tripleRemaining'),dt);
    p.heroState.shieldHaste=fade(state(p,'shieldHaste'),dt);
    if(isPantheonQCharging(p)){
      if(chargeInterrupted(p)){clearSpearCharge(p);return;}
      p.heroState.spearElapsed=Math.min(Q.maxHoldSeconds,state(p,'spearElapsed')+dt);
      const angle=spearAimAngle(p);
      p.facing=angle;
      if(state(p,'spearElapsed')>=Q.maxHoldSeconds-1e-9){
        executeCast(room,p,'Q',p.heroState.spearAimX??p.x+Math.cos(angle)*spearRange(p),p.heroState.spearAimY??p.y+Math.sin(angle)*spearRange(p));
      }
      return;
    }
    if(state(p,'starfallRemaining')>0){
      if(p.ccHardRemaining>0||p.charm||p.silenceRemaining>0||p.rootRemaining>0||p.knockback){endR(room,p,false);return;}
      p.heroState.starfallRemaining=fade(state(p,'starfallRemaining'),dt);
      if(state(p,'starfallRemaining')<=1e-9)withSkillFollow(p,'R',()=>endR(room,p,true));
    }
    const remaining=state(p,'shieldRemaining');
    if(remaining<=0)return;
    if(p.ccHardRemaining>0||p.charm||p.knockback){endE(room,p,false);return;}
    let elapsed=Math.min(dt,remaining),next=state(p,'shieldNext');
    const interval=E.duration/E.tickCount;
    while(state(p,'shieldTick')<E.tickCount&&next<=elapsed+1e-9){
      elapsed=Math.max(0,elapsed-next);
      p.heroState.shieldTick=state(p,'shieldTick')+1;
      withSkillFollow(p,'E',()=>eHit(room,p,false));next=interval;
    }
    p.heroState.shieldNext=fade(next,elapsed);
    p.heroState.shieldRemaining=fade(remaining,dt);
    if(state(p,'shieldRemaining')<=1e-9)withSkillFollow(p,'E',()=>endE(room,p,true));
  },
  modifyStats(p,stats){
    if(state(p,'shieldRemaining')>0)stats.ms*=1-E.movePenaltyPct;
    if(state(p,'shieldHaste')>0)stats.ms*=1+E.empoweredHastePct;
  },
  canMove(p){return state(p,'starfallRemaining')<=0;},
  canAttack(p){return !isPantheonQCharging(p)&&state(p,'shieldRemaining')<=0&&state(p,'starfallRemaining')<=0;},
  onOrder(p){if(isPantheonQCharging(p))p.heroState.spearOrderChanged=1;},
  requiresMobility(_p,skill){return skill==='W'||skill==='R';},
  onAttack(room,p,target){
    if(state(p,'tripleRemaining')<=0||target.kind==='structure')return;
    p.heroState.tripleRemaining=0;
    const damage=p.stats.ad*W.strikeAdRatio;
    return{damage,onHit(t){
      // First hit is resolved and credited by the normal AA pipeline. Each
      // additional strike is independently credited only when it lands.
      for(let i=1;i<W.strikeCount&&p.alive&&t.alive;i++){
        applyDamage(room,p,t,damage,'physical','aa');addStacks(p);
      }
    }};
  },
  onAttackHit(_room,p,target){if(target.kind!=='structure')addStacks(p);},
  beforeDamage(_room,p,amount,attacker){
    if(state(p,'shieldRemaining')<=0||!attacker||attacker.team===p.team||attacker.kind==='structure')return amount;
    const angle=state(p,'shieldAngle'),dx=attacker.x-p.x,dy=attacker.y-p.y,dist=Math.hypot(dx,dy);
    if(dist<1e-9)return amount;
    return (dx*Math.cos(angle)+dy*Math.sin(angle))/dist>=Math.cos(toRad(E.protectionHalfAngleDeg))-1e-9?0:amount;
  },
  afterDamage(room,p){if(!p.alive){clearSpearCharge(p);endE(room,p,false);endR(room,p,false);p.heroState.tripleRemaining=0;p.heroState.shieldHaste=0;}},
  passive(p){const stacks=state(p,'mortalWill');return{cd:0,maxCd:0,active:stacks>=P.maxStacks,stacks,maxStacks:P.maxStacks};},
  skillState(p,skill){
    if(skill==='Q'&&isPantheonQCharging(p))return{active:true,activeTimer:fade(Q.maxHoldSeconds,state(p,'spearElapsed')),activeDuration:Q.maxHoldSeconds,
      aimAngle:spearAimAngle(p),chargeRatio:spearRatio(p),geometry:{kind:'line',range:spearRange(p),closeRadius:Q.range,corridorRadius:Q.corridorRadius}};
    const timer=skill==='W'?state(p,'tripleRemaining'):skill==='E'?state(p,'shieldRemaining'):skill==='R'?state(p,'starfallRemaining'):0;
    return{active:p.alive&&timer>0,activeTimer:timer,activeDuration:skill==='W'?W.empowerDuration:skill==='E'?E.duration:skill==='R'?R.windup:undefined,...(skill==='E'&&timer>0?{aimAngle:state(p,'shieldAngle')}:{})};
  },
};
