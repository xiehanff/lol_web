import config from './config/braum.json' with {type:'json'};
import {applyCC,applyDamage,applyResistanceBuff,computeStats} from './combat.js';
import {addBraumStack,clearBraumMarks} from './braumPassive.js';
import {reduceBraumDamage} from './braumDefense.js';
import {BRIDGE_LEFT,BRIDGE_RIGHT,BRIDGE_TOP,BRIDGE_BOTTOM} from './constants.js';
import {isUntargetable} from './heroKits.js';
import type {HeroKit} from './heroKit.js';
import {addZone,beginCast,dashToTarget,direction,enemiesInRadius,launchLine} from './heroRuntime.js';
import type {GameRoomContext,PlayerEntity} from './types.js';

const {Q:{params:Q},W:{params:W},E:{params:E},R:{params:R}}=config.skills;
const ICE='#a5e6ff';

function bite(room:GameRoomContext,p:PlayerEntity,tx:number,ty:number,rank:number):boolean{
  if(!beginCast(p,'Q',Q.mana,Q.cd[rank],Q.castSeconds))return false;
  p.facing=direction(p,tx,ty).angle;
  const life=p.heroState,damage=Q.damage[rank]+p.stats.maxHp*Q.ownMaxHpRatio;
  launchLine(room,p,{
    tx,ty,range:Q.range,radius:Q.corridorRadius,speed:Q.missileSpeed,visual:'braum_q',maxHits:1,
    onHit(target){
      const dealt=applyDamage(room,p,target,damage,'magic','skill');
      if(target.alive)applyCC(room,target,'slow',Q.slowDuration,Q.slowPct,p.id);
      if(dealt>0&&p.alive&&p.heroState===life)addBraumStack(room,p,target,true);
    },
  });
  return true;
}

function leap(room:GameRoomContext,p:PlayerEntity,targetId:string|undefined,rank:number):boolean{
  const target=targetId?room.getUnit(targetId):p;
  if(!target?.alive||target.team!==p.team||target.kind==='structure'||(target.kind==='player'&&isUntargetable(target)))return false;
  if(target!==p&&(p.rootRemaining>0||p.knockback||Math.hypot(target.x-p.x,target.y-p.y)>W.range+target.radius))return false;
  if(!beginCast(p,'W',W.mana,W.cd[rank]))return false;
  applyResistanceBuff(p,W.resist[rank],W.duration,p.id,room);
  room.emitEffect({kind:'hero_area',visual:'braum_w',x:p.x,y:p.y,radius:p.radius,color:ICE},{subjectId:p.id});
  if(target!==p){
    dashToTarget(room,p,target,W.dashSpeed,arrived=>{
      if(arrived.kind!=='player'||!arrived.alive||arrived.team!==p.team)return;
      applyResistanceBuff(arrived,W.resist[rank],W.duration,p.id,room);
      room.emitEffect({kind:'hero_area',visual:'braum_w',x:arrived.x,y:arrived.y,radius:arrived.radius,color:ICE},{subjectId:arrived.id});
    });
  }
  return true;
}

function shield(room:GameRoomContext,p:PlayerEntity,tx:number,ty:number,rank:number):boolean{
  if((p.heroState.braumERemaining??0)>0||!beginCast(p,'E',E.mana,E.cd[rank],E.castSeconds))return false;
  const aim=direction(p,tx,ty);
  p.facing=aim.angle;
  Object.assign(p.heroState,{braumERemaining:E.duration,braumEAngle:aim.angle,braumERank:rank,braumEFirst:1});
  computeStats(p,room);
  return true;
}

function fissure(room:GameRoomContext,p:PlayerEntity,tx:number,ty:number,rank:number):boolean{
  if(!beginCast(p,'R',R.mana,R.cd[rank],R.castSeconds))return false;
  const aim=direction(p,tx,ty),origin={x:p.x,y:p.y};
  p.facing=aim.angle;
  let firstChampion=true,lastDistance=0,nextDistance=R.fissureSpacing;
  // Shared across overlapping segments; a target entering a fresh trail is
  // slowed immediately, then refreshed at a bounded cadence.
  const nextSlow=new WeakMap<object,number>();
  const trail=(distance:number)=>{
    lastDistance=distance;
    const x=origin.x+aim.dx*distance,y=origin.y+aim.dy*distance;
    addZone(room,p,{x,y,radius:R.corridorRadius,duration:R.fissureDuration,visual:'braum_r_fissure',cancelWhenOwnerReset:true,
      onTick(){
        for(const t of enemiesInRadius(room,p,x,y,R.corridorRadius)){
          if(t.x<BRIDGE_LEFT||t.x>BRIDGE_RIGHT||t.y<BRIDGE_TOP||t.y>BRIDGE_BOTTOM)continue;
          const life=t.kind==='player'?t.heroState:t;
          if(room.time+1e-8<(nextSlow.get(life)??0))continue;
          nextSlow.set(life,room.time+R.slowRefreshInterval);
          applyCC(room,t,'slow',R.slowDuration,R.slowPct,p.id);
        }
      }});
  };
  trail(0);
  const maxSegments=64;
  let segments=1;
  launchLine(room,p,{
    tx,ty,range:R.range,radius:R.corridorRadius,speed:R.speed,visual:'braum_r',wallMargin:0,blockable:false,cancelWhenOwnerReset:true,
    onHit(target){
      if(target.x<BRIDGE_LEFT||target.x>BRIDGE_RIGHT||target.y<BRIDGE_TOP||target.y>BRIDGE_BOTTOM)return;
      const primary=target.kind==='player'&&firstChampion;
      if(primary)firstChampion=false;
      applyDamage(room,p,target,R.damage[rank],'magic','skill');
      if(target.alive)applyCC(room,target,'knockup',primary?R.knockup[rank]:R.secondaryKnockup,0,p.id);
    },
    onTravel(_x,_y,distance){
      if(R.fissureSpacing<=0)return;
      while(nextDistance<=distance+1e-6&&segments<maxSegments){trail(nextDistance);nextDistance+=R.fissureSpacing;segments++;}
    },
    onEnd(x,y){
      const distance=Math.hypot(x-origin.x,y-origin.y);
      if(distance-lastDistance>1e-3)trail(distance);
    }
  });
  return true;
}

export const braumKit:HeroKit={
  cast(room,p,skill,tx,ty,rank,targetId){
    if(skill==='Q')return bite(room,p,tx,ty,rank);
    if(skill==='W')return leap(room,p,targetId,rank);
    if(skill==='E')return shield(room,p,tx,ty,rank);
    if(skill==='R')return fissure(room,p,tx,ty,rank);
    return false;
  },
  tick(_room,p,dt){
    p.heroState.braumERemaining=Math.max(0,(p.heroState.braumERemaining??0)-dt);
  },
  modifyStats(p,stats){
    if((p.heroState.braumERemaining??0)>0)stats.ms*=1+E.moveSpeedPct;
  },
  beforeDamage:reduceBraumDamage,
  onLeaveCombat(room,p){clearBraumMarks(room,p);},
  onAttackHit(room,p,target){addBraumStack(room,p,target,true);},
  onAllyDamage(room,p,attacker,target,amount,sourceTag,basicAttackHit){
    // Own hits of every Braum go through onAttackHit; avoid double counting
    // when more than one Braum is on the same team.
    if(sourceTag==='aa'&&basicAttackHit&&amount>0&&attacker.kind==='player'&&attacker.joined&&attacker.championId!=='braum')
      addBraumStack(room,p,target,false);
  },
  skillState(p,skill){
    if(skill==='W'){
      const buff=p.resistanceBuff;
      if(!p.alive||!buff||buff.remaining<=0||buff.sourceId!==p.id)return {};
      return {active:true,activeTimer:buff.remaining,activeDuration:W.duration};
    }
    const timer=skill==='E'?p.heroState.braumERemaining??0:0;
    if(!p.alive||timer<=0)return {};
    return {active:true,activeTimer:timer,activeDuration:E.duration,aimAngle:p.heroState.braumEAngle};
  },
};
