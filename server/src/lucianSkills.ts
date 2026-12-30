import {recentAttackTargetId,resetFollow,withSkillFollow} from './skillFollow.js';
import config from './config/lucian.json' with {type:'json'};
import {applyDamage,resetBasicAttack} from './combat.js';
import type {HeroKit} from './heroKit.js';
import {beginCast,dashToPoint,direction,enemiesInRadius,enemyTarget,launchLine,lineTargets} from './heroRuntime.js';
import type {CombatUnit,GameRoomContext,PlayerEntity} from './types.js';
import {sweepTerrain} from './physics.js';

const P=config.skills.P.params;
const Q=config.skills.Q.params;
const W=config.skills.W.params;
const E=config.skills.E.params;
const R=config.skills.R.params;

function armPassive(p:PlayerEntity):void {
  p.heroState.lucianPassiveRemaining=P.duration;
}
function stopQ(p:PlayerEntity):void {
  p.heroState.lucianQRemaining=0;
  p.heroTarget=undefined;
}
function stopR(p:PlayerEntity):void {
  p.heroState.lucianRRemaining=0;
}
function interrupted(p:PlayerEntity):boolean {
  return !p.alive||p.ccHardRemaining>0||p.silenceRemaining>0||!!p.knockback||!!p.charm;
}
function channeling(p:PlayerEntity):boolean {
  return p.alive&&(p.heroState.lucianRRemaining??0)>0;
}
function clearTransient(p:PlayerEntity):void {
  resetFollow(p);
  p.heroState.lucianPassiveRemaining=0;
  p.heroState.lucianWRemaining=0;
  p.heroState.lucianQArtUntil=0;
  p.heroMarks.clear();
  stopQ(p);
  stopR(p);
}

/** W reward belongs to Lucian's own confirmed follow-up hits; no permanent
 * haste state or ally event is needed. Marks refresh rather than stack. */
function triggerMark(room:GameRoomContext,p:PlayerEntity,target:CombatUnit,ownerLife=p.heroState):void {
  if(!p.alive||p.heroState!==ownerLife||p.ranks.W<=0||target.kind==='structure')return;
  if((p.heroMarks.get(target.id)??0)<=room.time)return;
  p.heroState.lucianWRemaining=W.speedDuration;
}
function damage(room:GameRoomContext,p:PlayerEntity,target:CombatUnit,amount:number,type:'physical'|'magic',ownerLife=p.heroState):void {
  if(applyDamage(room,p,target,amount,type,'skill')>0)triggerMark(room,p,target,ownerLife);
}
function refundDash(p:PlayerEntity,target:CombatUnit,ownerLife:PlayerEntity['heroState'],dealt:number,ordinary=false):void {
  if(!p.alive||p.heroState!==ownerLife||p.ranks.E<=0||target.kind!=='player'||target.team===p.team||dealt<=0)return;
  const refund=ordinary?E.basicChampionHitRefund:E.passiveChampionHitRefund;
  p.cooldowns.E=Math.max(0,p.cooldowns.E-refund);
}

/** Second shot is an independent homing damage event from the original launch
 * position. It does not enter the AA scheduler or roll/spend crit progress.
 * If first shot kills the target there is no second shot against its corpse. */
function fireAftershot(room:GameRoomContext,p:PlayerEntity,target:CombatUnit,origin:{x:number;y:number},amount:number,ownerLife:PlayerEntity['heroState']):void {
  if(!target.alive||room.getUnit(target.id)!==target||room.players.get(p.id)!==p)return;
  room.projectiles.push({
    id:'proj_'+room.nextEntityId++,kind:'hero_aa',visual:'lucian_p',team:p.team,ownerLife,
    ownerId:p.id,ownerColor:p.themeColor.light,targetId:target.id,
    x:origin.x,y:origin.y,vx:0,vy:0,speed:P.secondProjectileSpeed,radius:P.secondProjectileRadius,
    damage:amount,critical:false,dmgType:'physical',sourceTag:'aa',
    onHit(hit,dealt){refundDash(p,hit,ownerLife,dealt);triggerMark(room,p,hit,ownerLife);}
  });
}

function resolveQ(room:GameRoomContext,p:PlayerEntity):void {
  const target=p.heroTarget?room.getUnit(p.heroTarget):null;
  let angle=p.heroState.lucianQAngle;
  if(target?.alive&&target.team!==p.team&&Math.hypot(target.x-p.x,target.y-p.y)<=Q.lineRange+target.radius){
    angle=direction(p,target.x,target.y).angle;
  }
  const endX=p.x+Math.cos(angle)*Q.lineRange,endY=p.y+Math.sin(angle)*Q.lineRange;
  const amount=p.heroState.lucianQDamage;
  stopQ(p);
  p.facing=angle;
  // Keep the firing pose through the short visual flash without extending cast lock.
  p.heroState.lucianQArtUntil=room.time+.22;p.heroState.lucianQArtFacing=angle;
  room.emitEffect({kind:'hero_line',visual:'lucian_q',x:p.x,y:p.y,x2:endX,y2:endY,radius:Q.corridorRadius,color:'#36cbd0',duration:.20});
  for(const enemy of lineTargets(room,p,endX,endY,Q.lineRange,Q.corridorRadius)){
    if(enemy.alive)damage(room,p,enemy,amount,'physical');
  }
}

function explodeW(room:GameRoomContext,p:PlayerEntity,x:number,y:number,amount:number,ownerLife:PlayerEntity['heroState']):void {
  room.emitEffect({kind:'hero_area',visual:'lucian_w',x,y,radius:W.radius,color:'#36cbd0'});
  for(const enemy of enemiesInRadius(room,p,x,y,W.radius)){
    if(!enemy.alive)continue;
    damage(room,p,enemy,amount,'magic',ownerLife);
    // A new mark begins only after damage, so W itself does not proc its
    // newly-applied movement buff. Do not leave stale marks on corpses.
    if(enemy.alive&&p.alive&&p.heroState===ownerLife)p.heroMarks.set(enemy.id,room.time+W.markDuration);
  }
}

function fireRBullet(room:GameRoomContext,p:PlayerEntity):void {
  const s=p.heroState,angle=s.lucianRAngle,amount=s.lucianRDamage;
  const aimX=p.x+Math.cos(angle)*R.range,aimY=p.y+Math.sin(angle)*R.range;
  launchLine(room,p,{
    tx:aimX,ty:aimY,range:R.range,aimDistance:s.lucianRAimDistance,radius:R.corridorRadius,speed:R.speed,
    visual:'lucian_r',maxHits:1,
    onHit(target){damage(room,p,target,amount,'physical',s);}
  });
  s.lucianREmitted=(s.lucianREmitted??0)+1;
}

function updateChannel(room:GameRoomContext,p:PlayerEntity,dt:number):void {
  const s=p.heroState,previous=s.lucianRRemaining??0;
  if(previous<=0)return;
  if(interrupted(p)){stopR(p);return;}
  const remaining=Math.max(0,previous-dt);
  const elapsed=R.duration-remaining,total=s.lucianRTotal;
  // Emit exactly the configured finite bullet count over time, even if tick
  // intervals vary. Every bullet is a separate first-collision skillshot.
  const wanted=Math.min(total,Math.floor(elapsed*total/R.duration+1e-8)+1);
  while((s.lucianREmitted??0)<wanted)fireRBullet(room,p);
  s.lucianRRemaining=remaining;
}

export const lucianKit:HeroKit={
  reset(p){
    resetFollow(p);
    p.heroState={};
    p.heroMarks.clear();
    p.heroTarget=undefined;
  },
  tick(room,p,dt){
    const s=p.heroState;
    s.lucianPassiveRemaining=Math.max(0,(s.lucianPassiveRemaining??0)-dt);
    s.lucianWRemaining=Math.max(0,(s.lucianWRemaining??0)-dt);
    for(const [id,until] of p.heroMarks){
      if(until<=room.time||!room.getUnit(id)?.alive)p.heroMarks.delete(id);
    }
    if((s.lucianQRemaining??0)>0){
      if(interrupted(p))stopQ(p);
      else{
        s.lucianQRemaining=Math.max(0,s.lucianQRemaining-dt);
        if(s.lucianQRemaining<=0)withSkillFollow(p,'Q',()=>resolveQ(room,p));
      }
    }
    withSkillFollow(p,'R',()=>updateChannel(room,p,dt));
  },
  afterDamage(_room,p,_attacker,_amount,_sourceTag){
    if(!p.alive)clearTransient(p);
    else if(interrupted(p))stopR(p);
  },
  modifyStats(p,stats){
    if(p.ranks.W>0&&(p.heroState.lucianWRemaining??0)>0){
      stats.ms*=1+W.speedBonusPct[p.ranks.W-1];
    }
  },
  canAttack(p){
    return !channeling(p);
  },
  passive(p){
    const active=p.alive&&(p.heroState.lucianPassiveRemaining??0)>0;
    return {cd:0,maxCd:0,active,stacks:active?1:0,maxStacks:1};
  },
  skillState(p,skill){
    if(skill==='W'){
      const activeTimer=p.alive?p.heroState.lucianWRemaining??0:0;
      return {active:activeTimer>0,activeTimer,activeDuration:W.speedDuration};
    }
    if(skill==='R'){
      const activeTimer=p.alive?p.heroState.lucianRRemaining??0:0;
      return {active:activeTimer>0,activeTimer,activeDuration:R.duration,aimAngle:activeTimer>0?p.heroState.lucianRAngle:undefined};
    }
    return {};
  },
  onAttack(room,p,_target){
    const ownerLife=p.heroState;
    const armed=(p.heroState.lucianPassiveRemaining??0)>0;
    if(!armed)return {onHit(hit,dealt){refundDash(p,hit,ownerLife,dealt,true);triggerMark(room,p,hit,ownerLife);}};
    p.heroState.lucianPassiveRemaining=0;
    const baseAd=p.stats.ad,level=p.level,origin={x:p.x,y:p.y};
    return {
      onHit(hit,dealt){
        const ratio=hit.kind==='structure'?P.structureSecondDamageRatio:
          Math.min(P.maxSecondDamageRatio,P.secondDamageRatio+(level-1)*P.secondDamagePerLevel);
        triggerMark(room,p,hit,ownerLife);
        refundDash(p,hit,ownerLife,dealt);
        fireAftershot(room,p,hit,origin,baseAd*ratio,ownerLife);
      }
    };
  },
  cast(room,p,skill,tx,ty,rIdx,targetId){
    if(channeling(p)){
      if(skill==='R'){stopR(p);return true;}
      if(skill!=='E')return false;
    }
    if((p.heroState.lucianQRemaining??0)>0)return false;
    if(p.anim==='cast'&&p.animTimer>0)return false;
    if(skill==='Q'){
      if(p.cooldowns.Q>0||p.mp<Q.mana[rIdx])return false;
      const target=enemyTarget(room,p,targetId,Q.range,'Q');
      if(!target)return false;
      if(!beginCast(p,'Q',Q.mana[rIdx],Q.cd[rIdx],Q.castSeconds))return false;
      p.heroTarget=target.id;
      p.facing=direction(p,target.x,target.y).angle;
      p.heroState.lucianQAngle=p.facing;
      p.heroState.lucianQRemaining=Q.castSeconds;
      p.heroState.lucianQDamage=Q.damage[rIdx]+p.stats.bonusAd*Q.bonusAdRatio;
      armPassive(p);
      return true;
    }
    if(skill==='W'){
      if(!beginCast(p,'W',W.mana,W.cd[rIdx],W.castSeconds))return false;
      p.facing=direction(p,tx,ty).angle;
      const amount=W.damage[rIdx]+p.stats.bonusAd*W.bonusAdRatio,ownerLife=p.heroState;
      launchLine(room,p,{
        tx,ty,range:W.range,radius:W.corridorRadius,speed:W.speed,visual:'lucian_w',maxHits:1,
        onEnd(x,y){explodeW(room,p,x,y,amount,ownerLife);}
      });
      armPassive(p);
      return true;
    }
    if(skill==='E'){
      if(!p.alive||p.rootRemaining>0||p.dash||p.cooldowns.E>0||p.mp<E.mana[rIdx])return false;
      // Validate the actual reachable segment before paying; a completely
      // blocked direction or a zero-length click is not a successful reset.
      const aim=direction(p,tx,ty),requested=Math.min(E.range,Math.hypot(tx-p.x,ty-p.y));
      if(requested<=.001||sweepTerrain(room,p.x,p.y,aim.dx,aim.dy,requested,p.radius)<=.001)return false;
      const resumeTarget=channeling(p)?undefined:recentAttackTargetId(room,p);
      if(!dashToPoint(room,p,tx,ty,E.range,E.speed,()=>{}))return false;
      const dash=p.dash as PlayerEntity['dash'];
      if(dash)dash.resumeAttackTargetId=resumeTarget;
      beginCast(p,'E',E.mana[rIdx],E.cd[rIdx]);
      resetBasicAttack(p);
      armPassive(p);
      return true;
    }
    if(skill==='R'){
      if(!beginCast(p,'R',R.mana,R.cd[rIdx]))return false;
      p.attackTargetId=null;
      p.attackMoveTarget=null;
      p.pendingCast=null;
      p.aaWindup=0;
      p.aaWindupTargetId=null;
      p.aaEmpoweredSnapshot=false;
      p.anim=p.moveTarget?'walk':'idle';
      p.animTimer=0;
      const s=p.heroState;
      s.lucianRAngle=direction(p,tx,ty).angle;s.lucianRAimDistance=Math.hypot(tx-p.x,ty-p.y);
      p.facing=s.lucianRAngle;
      s.lucianRDamage=R.damage[rIdx]+p.stats.ad*R.adRatio;
      s.lucianRTotal=R.bulletCount[rIdx];
      s.lucianREmitted=0;
      s.lucianRRemaining=R.duration;
      fireRBullet(room,p);
      armPassive(p);
      return true;
    }
    return false;
  }
};
