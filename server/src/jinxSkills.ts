import config from './config/jinx.json' with { type: 'json' };
import { applyCC, applyDamage,applyAttackBonusDamage, computeStats } from './combat.js';
import { BRIDGE_LEFT, BRIDGE_RIGHT, BRIDGE_TOP, BRIDGE_BOTTOM } from './constants.js';
import type { HeroKit } from './heroKit.js';
import { addZone, beginCast, direction, enemiesInRadius, groundPoint, launchLine, removeZoneById } from './heroRuntime.js';
import type { GameRoomContext, PlayerEntity } from './types.js';

const { P, Q, W, E, R } = config.skills;
const passive=P.params,q=Q.params,w=W.params,e=E.params,r=R.params;
const state=(p:PlayerEntity,key:string)=>p.heroState[key]??0;
const rocket=(p:PlayerEntity)=>p.ranks.Q>0&&state(p,'jinxRocket')>0&&p.mp>=q.rocketMana;
const GOLD='#ffb05b';
const ZAP_RELEASE_ART_SECONDS=.12;

function activatePassive(room:GameRoomContext,p:PlayerEntity):void{
  if(!p.alive)return;
  p.heroState.jinxExcited=passive.duration;
  p.heroState.jinxMoveTimer=passive.moveDecaySeconds;
  room.emitEffect({kind:'hero_area',visual:'jinx_p',x:p.x,y:p.y,radius:p.radius,color:GOLD},{subjectId:p.id});
  computeStats(p,room);
}

function chargingZap(p:PlayerEntity):boolean{
  return p.alive&&state(p,'jinxZap')>0;
}
function clearZap(p:PlayerEntity):void{
  p.heroState.jinxZap=0;
  if(p.anim==='cast'&&p.castSkill==='W'){p.anim='idle';p.animTimer=0;}
}
function zap(room:GameRoomContext,p:PlayerEntity,angle:number,rank:number,damage:number):void{
  const tx=p.x+Math.cos(angle)*w.range,ty=p.y+Math.sin(angle)*w.range;
  p.facing=angle;
  p.heroState.jinxZapReleaseArt=ZAP_RELEASE_ART_SECONDS;
  launchLine(room,p,{
    tx,ty,range:w.range,aimDistance:p.heroState.jinxZapAimDistance,radius:w.corridorRadius,speed:w.missileSpeed,visual:'jinx_w',maxHits:1,
    onHit(target){
      applyDamage(room,p,target,damage,'physical','skill');
      applyCC(room,target,'slow',w.slowDuration,w.slowPct[rank],p.id);
    },
  });
}

function deployTraps(room:GameRoomContext,p:PlayerEntity,tx:number,ty:number,rank:number):void{
  const center=groundPoint(room,p,tx,ty,e.range);
  const d=direction(p,center.x,center.y);
  const hit=new Set<string>();
  for(let i=0;i<e.trapCount;i++){
    const offset=(i-(e.trapCount-1)/2)*e.spacing;
    const x=Math.max(BRIDGE_LEFT,Math.min(BRIDGE_RIGHT,center.x-d.dy*offset));
    const y=Math.max(BRIDGE_TOP,Math.min(BRIDGE_BOTTOM,center.y+d.dx*offset));
    let elapsed=0,triggered=false;
    const id=addZone(room,p,{
      x,y,radius:e.radius,duration:e.duration+e.armSeconds,armSeconds:e.armSeconds,visual:'jinx_e_trap',
      onTick(dt){
        elapsed+=dt;
        if(triggered||elapsed+1e-8<e.armSeconds)return;
        const target=enemiesInRadius(room,p,x,y,e.radius)
          .filter(t=>t.kind==='player'&&!hit.has(t.id))
          .sort((a,b)=>Math.hypot(a.x-x,a.y-y)-Math.hypot(b.x-x,b.y-y))[0];
        if(!target)return;
        triggered=true;hit.add(target.id);
        applyDamage(room,p,target,e.damage[rank],'magic','skill');
        applyCC(room,target,'root',e.rootDuration,0,p.id);
        room.emitEffect({kind:'hero_area',visual:'jinx_e',x,y,radius:e.radius,color:GOLD});
        removeZoneById(room,p,id);
      },
    });
  }
}

function castRocket(room:GameRoomContext,p:PlayerEntity,tx:number,ty:number,rank:number):void{
  const base=r.damage[rank]+p.stats.ad*r.adRatio;
  launchLine(room,p,{
    tx,ty,range:r.range,radius:r.corridorRadius,speed:r.missileSpeed,visual:'jinx_r',maxHits:1,championsOnly:true,
    onHit(target,traveled){
      if(target.kind!=='player')return;
      const {x,y}=target;
      const progress=Math.min(1,Math.max(0,traveled/r.maxDamageDistance));
      const damage=base*(r.minDistanceMultiplier+(1-r.minDistanceMultiplier)*progress);
      const execute=Math.max(0,target.stats.maxHp-target.hp)*r.missingHpRatio[rank];
      applyDamage(room,p,target,damage+execute,'physical','skill');
      for(const other of enemiesInRadius(room,p,x,y,r.splashRadius)){
        if(other.id!==target.id)applyDamage(room,p,other,damage*r.splashDamageRatio,'physical','skill');
      }
      room.emitEffect({kind:'hero_area',visual:'jinx_r',x,y,radius:r.splashRadius,color:GOLD});
    },
  });
}

export const jinxKit:HeroKit={
  reset(p){
    for(const name of ['jinxRocket','jinxStacks','jinxStackTimer','jinxExcited','jinxMoveTimer','jinxZap','jinxZapReleaseArt'])p.heroState[name]=0;
  },
  tick(room,p,dt){
    for(const name of ['jinxStackTimer','jinxExcited','jinxMoveTimer','jinxZapReleaseArt'])p.heroState[name]=Math.max(0,state(p,name)-dt);
    if(state(p,'jinxStackTimer')<=0)p.heroState.jinxStacks=0;
    if(p.mp<q.rocketMana)p.heroState.jinxRocket=0;
    if(state(p,'jinxZap')>0){
      if(!p.alive||p.ccHardRemaining>0||p.charm||p.silenceRemaining>0||p.knockback)clearZap(p);
      else{
        const remaining=state(p,'jinxZap')-dt;
        if(remaining<=1e-8){
          clearZap(p);
          zap(room,p,state(p,'jinxZapAngle'),state(p,'jinxZapRank'),state(p,'jinxZapDamage'));
        }else{
          p.heroState.jinxZap=remaining;
          p.facing=state(p,'jinxZapAngle');
        }
      }
    }
  },
  canMove(p){return !chargingZap(p);},
  canAttack(p){return !chargingZap(p);},
  modifyStats(p,stats){
    if(state(p,'jinxExcited')>0)stats.as*=1+passive.attackSpeedPct;
    stats.ms*=1+passive.moveSpeedPct*state(p,'jinxMoveTimer')/passive.moveDecaySeconds;
    if(p.ranks.Q<=0)return;
    if(rocket(p)){
      stats.range+=q.bonusRange[p.ranks.Q-1];
      stats.as*=q.rocketAttackSpeedMultiplier;
    }else stats.as*=1+q.minigunAttackSpeedPct[p.ranks.Q-1]*state(p,'jinxStacks')/q.minigunMaxStacks;
  },
  onAttack(room,p,target){
    if(p.ranks.Q<=0)return;
    if(rocket(p)){
      p.mp-=q.rocketMana;
      if(p.mp<q.rocketMana)p.heroState.jinxRocket=0;
      const damage=p.stats.ad*q.rocketDamageRatio;
      return{
        damage,visual:'jinx_rocket_aa',projectileRadius:q.rocketRadius,projectileSpeed:q.rocketSpeed,
        onHit(primary){
          // Splash is an independent non-critical AA hit; never applies to other towers.
          for(const other of enemiesInRadius(room,p,primary.x,primary.y,q.rocketSplashRadius)){
            if(other.id!==primary.id)applyAttackBonusDamage(room,p,other,damage,'physical');
          }
          room.emitEffect({kind:'hero_area',visual:'jinx_q',x:primary.x,y:primary.y,radius:q.rocketSplashRadius,color:GOLD});
        },
      };
    }
    p.heroState.jinxStacks=Math.min(q.minigunMaxStacks,state(p,'jinxStacks')+1);
    p.heroState.jinxStackTimer=q.minigunStackDuration;
    return {damage:p.stats.ad};
  },
  onStructureTakedown(room,p){activatePassive(room,p);},
  onTakedown(room,p,victim){
    const damageTime=victim.recentDamagers.get(p.id);
    if(damageTime!==undefined&&room.time-damageTime<=passive.takedownWindow)activatePassive(room,p);
  },
  passive(p){
    return {cd:0,maxCd:0,active:state(p,'jinxExcited')>0};
  },
  skillState(p,skill){
    if(skill==='Q')return{
      active:rocket(p),charges:state(p,'jinxStacks'),maxCharges:q.minigunMaxStacks,
      activeTimer:state(p,'jinxStackTimer'),
    };
    if(skill==='W'&&chargingZap(p))return{
      active:true,activeTimer:state(p,'jinxZap'),activeDuration:w.castSeconds,aimAngle:state(p,'jinxZapAngle'),aimDistance:state(p,'jinxZapAimDistance'),
    };
    if(skill==='W'&&p.alive&&state(p,'jinxZapReleaseArt')>0)return{aimAngle:state(p,'jinxZapAngle')};
    return {};
  },
  cast(room,p,skill,tx,ty,rank){
    if(state(p,'jinxZap')>0)return false;
    switch(skill){
      case 'Q':
        if(!rocket(p)&&p.mp<q.rocketMana)return false;
        if(!beginCast(p,skill,q.mana,q.cd))return false;
        p.heroState.jinxRocket=rocket(p)?0:1;
        computeStats(p,room);
        return true;
      case 'W':
        if(!beginCast(p,skill,w.mana,w.cd[rank],w.castSeconds))return false;
        // Capture aim once. Both the snapshot guide and eventual projectile use it.
        p.facing=direction(p,tx,ty).angle;
        p.heroState.jinxZapReleaseArt=0;p.heroState.jinxZap=w.castSeconds;p.heroState.jinxZapAngle=p.facing;p.heroState.jinxZapAimDistance=Math.hypot(tx-p.x,ty-p.y);
        p.heroState.jinxZapRank=rank;p.heroState.jinxZapDamage=w.damage[rank]+p.stats.ad*w.adRatio;
        return true;
      case 'E':
        if(!beginCast(p,skill,e.mana,e.cd[rank],e.castSeconds))return false;
        deployTraps(room,p,tx,ty,rank);
        return true;
      case 'R':
        if(!beginCast(p,skill,r.mana,r.cd[rank],r.castSeconds))return false;
        p.facing=direction(p,tx,ty).angle;
        castRocket(room,p,tx,ty,rank);
        return true;
      default:return false;
    }
  },
};
