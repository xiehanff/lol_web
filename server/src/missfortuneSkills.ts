import {withSkillFollow} from './skillFollow.js';
import config from './config/missfortune.json' with { type: 'json' };
import { applyCC, applyDamage, computeStats } from './combat.js';
import type { HeroKit } from './heroKit.js';
import {
  addZone, beginCast, coneTargets, direction, enemiesInRadius,
  enemyTarget, groundPoint, launchHoming,
} from './heroRuntime.js';
import type { CombatUnit, GameRoomContext, PlayerEntity } from './types.js';

const { P, Q, W, E, R } = config.skills;
const passive = P.params, q = Q.params, w = W.params, e = E.params, r = R.params;
const timer = (p:PlayerEntity,key:string) => p.heroState[key] ?? 0;
const channeling = (p:PlayerEntity) => timer(p,'mfChannel') > 0;
const COLOR = '#ff896a';

function switchTargetBonus(p:PlayerEntity,target:CombatUnit,ad=p.stats.ad,level=p.level,ownerLife=p.heroState):number {
  if (target.kind === 'structure') return 0;
  const live = p.heroState === ownerLife;
  const switched = live && p.heroTarget !== target.id;
  if (live) p.heroTarget = target.id;
  return switched ? ad * (passive.bonusAdRatio + (level-1)*passive.bonusPerLevel) : 0;
}

function doubleUp(room:GameRoomContext,p:PlayerEntity,target:CombatUnit,rank:number):void {
  const launchDir = direction(p,target.x,target.y);
  const launchAd = p.stats.ad, launchLevel = p.level, ownerLife = p.heroState;
  const launchDamage = q.damage[rank] + launchAd*q.adRatio;
  p.facing = launchDir.angle;
  launchHoming(room,p,target,{
    speed:q.missileSpeed,radius:q.projectileRadius,visual:'missfortune_q',damage:launchDamage,dmgType:'physical',
    resolveDamage:hit=>launchDamage+switchTargetBonus(p,hit,launchAd,launchLevel,ownerLife),
    onHit(first) {
      const origin={x:first.x,y:first.y};
      const halfAngle=q.bounceHalfAngleDeg*Math.PI/180;
      const second=enemiesInRadius(room,p,origin.x,origin.y,q.bounceRange)
        .filter(t=>t.id!==first.id&&(t.kind!=='player'||room.isEnemyVisibleToTeam(t,p.team)))
        .filter(t=>{
          const dx=t.x-origin.x,dy=t.y-origin.y,dist=Math.hypot(dx,dy);
          return dist>.01&&(dx*launchDir.dx+dy*launchDir.dy)/dist>=Math.cos(halfAngle);
        })
        .sort((a,b)=>Math.hypot(a.x-origin.x,a.y-origin.y)-Math.hypot(b.x-origin.x,b.y-origin.y))[0];
      if(!second)return;
      const bounceAd=p.stats.ad,bounceLevel=p.level;
      const bounceBase=launchDamage*(first.alive?1:q.bounceKillMultiplier);
      launchHoming(room,p,second,{
        startX:origin.x,startY:origin.y,speed:q.bounceSpeed,radius:q.projectileRadius,
        visual:'missfortune_q_bounce',damage:bounceBase,dmgType:'physical',
        resolveDamage:hit=>bounceBase+switchTargetBonus(p,hit,bounceAd,bounceLevel,ownerLife),
      });
    },
  });
}

function makeItRain(room:GameRoomContext,p:PlayerEntity,tx:number,ty:number,rank:number):void {
  const {x,y}=groundPoint(room,p,tx,ty,e.range);
  const damage=e.damage[rank]*e.tickInterval/e.duration;
  let elapsed=0;
  addZone(room,p,{
    x,y,radius:e.radius,duration:e.duration,visual:'missfortune_e',
    onTick(dt){
      elapsed+=dt;
      while(elapsed+1e-8>=e.tickInterval){
        elapsed-=e.tickInterval;
        for(const target of enemiesInRadius(room,p,x,y,e.radius)){
          applyDamage(room,p,target,damage,'magic','skill');
          applyCC(room,target,'slow',e.slowDuration,e.slowPct[rank],p.id);
        }
      }
    },
  });
}

function stopChannel(p:PlayerEntity):void {
  if(!channeling(p))return;
  p.heroState.mfChannel=0;
  p.heroState.mfWaves=0;
  if(p.anim==='cast'&&p.castSkill==='R'){
    p.anim='idle';
    p.animTimer=0;
  }
}
function channelTick(room:GameRoomContext,p:PlayerEntity,dt:number):void {
  if (!channeling(p)) return;
  if (!p.alive||p.ccHardRemaining>0||p.silenceRemaining>0||p.charm||p.knockback){
    stopChannel(p);
    return;
  }
  const rank=timer(p,'mfRank'),angle=timer(p,'mfAngle');
  const remaining=timer(p,'mfChannel'),elapsed=r.duration-remaining+Math.min(dt,remaining);
  const interval=(r.duration-r.firstWaveDelay)/r.waves[rank];
  const lastIndex=Math.min(r.waves[rank],Math.floor((elapsed-r.firstWaveDelay+1e-8)/interval)+1);
  while(timer(p,'mfWaves')<lastIndex){
    p.heroState.mfWaves=timer(p,'mfWaves')+1;
    const halfAngle=r.coneHalfAngleDeg*Math.PI/180;
    const tx=p.x+Math.cos(angle)*r.range,ty=p.y+Math.sin(angle)*r.range;
    for(const target of coneTargets(room,p,tx,ty,r.range,halfAngle)){
      applyDamage(room,p,target,timer(p,'mfWaveDamage'),'physical','skill');
    }
    room.emitEffect({kind:'hero_cone',visual:'missfortune_r',x:p.x,y:p.y,angle,halfAngle,radius:r.range,color:COLOR});
  }
  if(elapsed>=r.duration-1e-8)stopChannel(p);
  else{
    p.heroState.mfChannel=r.duration-elapsed;
    p.anim='cast';p.animTimer=p.heroState.mfChannel;p.castSkill='R';p.facing=angle;
  }
}

export const missfortuneKit:HeroKit={
  reset(p){
    p.heroTarget=undefined;
    p.heroState.mfW=0;
    p.heroState.mfLastThreat=0;
    p.heroState.mfChannel=0;
    p.heroState.mfWaves=0;
  },
  tick(room,p,dt){
    p.heroState.mfW=Math.max(0,timer(p,'mfW')-dt);
    p.heroState.mfLastThreat=Math.max(0,timer(p,'mfLastThreat')-dt);
    withSkillFollow(p,'R',()=>channelTick(room,p,dt));
  },
  modifyStats(p,stats){
    if(p.ranks.W<=0)return;
    if(timer(p,'mfW')>0){
      stats.ms*=1+w.activeMovePct;
      stats.as*=1+w.attackSpeedPct[p.ranks.W-1];
    }else if(timer(p,'mfLastThreat')<=0)stats.ms*=1+w.passiveMovePct[p.ranks.W-1];
  },
  afterDamage(_room,p,attacker,_amount){
    if(attacker&&attacker.team!==p.team&&(attacker.kind==='player'||attacker.kind==='structure')){
      p.heroState.mfLastThreat=w.passiveDelay;
    }
  },
  onAttack(_room,p,_target){
    const ad=p.stats.ad,level=p.level,ownerLife=p.heroState;
    return {damage:ad,resolveDamage:hit=>ad+switchTargetBonus(p,hit,ad,level,ownerLife)};
  },
  canMove(p){return !channeling(p);},
  canAttack(p){return !channeling(p);},
  onOrder(p){stopChannel(p);},
  passive(){return {cd:0,maxCd:0,active:true};},
  skillState(p,skill){
    if(skill==='W')return {active:timer(p,'mfW')>0,activeTimer:timer(p,'mfW'),activeDuration:w.duration};
    if(skill==='R'&&channeling(p))return {
      active:true,activeTimer:timer(p,'mfChannel'),activeDuration:r.duration,
      charges:r.waves[timer(p,'mfRank')]-timer(p,'mfWaves'),
      maxCharges:r.waves[timer(p,'mfRank')],
      aimAngle:timer(p,'mfAngle'),
    };
    return {};
  },
  cast(room,p,skill,tx,ty,rank,targetId){
    if(channeling(p))return false;
    switch(skill){
      case 'Q':{
        if(p.cooldowns.Q>0||p.mp<q.mana)return false;
        const target=enemyTarget(room,p,targetId,q.range,skill);
        if(!target||!beginCast(p,skill,q.mana,q.cd[rank],q.castSeconds))return false;
        doubleUp(room,p,target,rank);
        return true;
      }
      case 'W':
        if(!beginCast(p,skill,w.mana,w.cd[rank]))return false;
        p.heroState.mfW=w.duration;
        computeStats(p,room);
        return true;
      case 'E':
        if(!beginCast(p,skill,e.mana,e.cd[rank],e.castSeconds))return false;
        makeItRain(room,p,tx,ty,rank);
        return true;
      case 'R':
        if(!beginCast(p,skill,r.mana,r.cd[rank],r.castSeconds))return false;
        p.moveTarget=null;p.attackTargetId=null;p.attackMoveTarget=null;p.pendingCast=null;
        p.heroState.mfChannel=r.duration;p.heroState.mfWaves=0;p.heroState.mfRank=rank;
        p.heroState.mfWaveDamage=p.stats.ad*r.damageAdRatio[rank];
        p.heroState.mfAngle=direction(p,tx,ty).angle;p.facing=p.heroState.mfAngle;
        return true;
      default:return false;
    }
  }
};
