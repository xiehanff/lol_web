import leona from './config/leona.json' with { type:'json' };
import {applyCC,applyDamage,computeStats,resetBasicAttack} from './combat.js';
import type {HeroKit} from './heroKit.js';
import {addZone,beginCast,dashToTarget,direction,enemiesInRadius,enemyTarget,findZone,groundPoint} from './heroRuntime.js';
import type {CombatUnit,GameRoomContext,PlayerEntity} from './types.js';

const {P:{params:P},Q:{params:Q},W:{params:W},E:{params:E},R:{params:R}}=leona.skills;
const GOLD='#f8cb5a';
const state=(p:PlayerEntity,k:string)=>p.heroState[k]??0;
function mark(room:GameRoomContext,p:PlayerEntity,t:CombatUnit){
  if(t.alive&&t.kind!=='structure'&&t.team!==p.team)p.heroMarks.set(t.id,room.time+P.duration);
}
function hit(room:GameRoomContext,p:PlayerEntity,t:CombatUnit,damage:number){
  if(applyDamage(room,p,t,damage,'magic','skill')>0)mark(room,p,t);
}
function eclipse(room:GameRoomContext,p:PlayerEntity,rank:number):boolean{
  if(findZone(room,p,'leona_w')||!beginCast(p,'W',W.mana,W.cd[rank]))return false;
  p.heroState.wResist=W.resist[rank];p.heroState.wBuff=W.duration;p.heroState.wBuffDuration=W.duration;
  computeStats(p,room);
  const initialState=p.heroState;
  addZone(room,p,{
    x:p.x,y:p.y,radius:W.radius,duration:W.duration,visual:'leona_w',visibility:'owner',cancelWhenOwnerReset:true,
    onTick:()=>{const zone=findZone(room,p,'leona_w');if(zone){zone.x=p.x;zone.y=p.y;}},
    onEnd:()=>{
      if(!p.alive||p.heroState!==initialState)return;
      const victims=enemiesInRadius(room,p,p.x,p.y,W.radius);
      if(victims.length>0){p.heroState.wBuff=W.extendDuration;p.heroState.wBuffDuration=W.extendDuration;}
      room.emitEffect({kind:'hero_area',visual:'leona_w',x:p.x,y:p.y,radius:W.radius,color:GOLD});
      for(const t of victims)hit(room,p,t,W.damage[rank]);
      computeStats(p,room);
    },
  });
  return true;
}
function blade(room:GameRoomContext,p:PlayerEntity,targetId:string|undefined,rank:number):boolean{
  if(p.cooldowns.E>0||p.mp<E.mana)return false;
  const selected=targetId?room.getUnit(targetId):null;
  // Only enemy heroes can be locked; a minion or empty ground never consumes E.
  if(selected?.kind!=='player')return false;
  const target=enemyTarget(room,p,targetId,E.range,'E');
  if(!target||!beginCast(p,'E',E.mana,E.cd[rank],E.castSeconds))return false;
  resetBasicAttack(p);
  p.facing=direction(p,target.x,target.y).angle;
  // Sword flash is visual only: the selected target receives the hit directly.
  room.emitEffect({kind:'hero_line',visual:'leona_e',x:p.x,y:p.y,x2:target.x,y2:target.y,radius:E.visualRadius,color:GOLD});
  hit(room,p,target,E.damage[rank]);
  if(target.alive){
    applyCC(room,target,'root',E.rootDuration,0,p.id);
    if(p.alive&&!p.dash&&p.rootRemaining<=0&&p.ccHardRemaining<=0&&!p.charm){
      dashToTarget(room,p,target,E.dashSpeed,()=>{});
    }
  }
  return true;
}
function flare(room:GameRoomContext,p:PlayerEntity,tx:number,ty:number,rank:number):boolean{
  if(!beginCast(p,'R',R.mana,R.cd[rank],R.castSeconds))return false;
  p.facing=direction(p,tx,ty).angle;
  const {x,y}=groundPoint(room,p,tx,ty,R.range);
  const initialState=p.heroState;
  addZone(room,p,{x,y,radius:R.innerRadius,duration:R.delay,visual:'leona_r_center',cancelWhenOwnerReset:true});
  addZone(room,p,{x,y,radius:R.radius,duration:R.delay,visual:'leona_r',cancelWhenOwnerReset:true,onEnd:()=>{
    if(!p.alive||p.heroState!==initialState)return;
    room.emitEffect({kind:'hero_area',visual:'leona_r',x,y,radius:R.radius,color:GOLD});
    room.emitEffect({kind:'hero_area',visual:'leona_r',x,y,radius:R.innerRadius,color:'#fff6c8'});
    for(const t of enemiesInRadius(room,p,x,y,R.radius)){
      hit(room,p,t,R.damage[rank]);
      if(!t.alive)continue;
      if(Math.hypot(t.x-x,t.y-y)<=R.innerRadius+t.radius)applyCC(room,t,'stun',R.stunDuration,0,p.id);
      else applyCC(room,t,'slow',R.slowDuration,R.slowPct,p.id);
    }
  }});
  return true;
}
export const leonaKit:HeroKit={
  cast(room,p,skill,tx,ty,rank,targetId){
    switch(skill){
      case 'Q':
        if(state(p,'qEmpower')>0||!beginCast(p,'Q',Q.mana,Q.cd[rank]))return false;
        p.heroState.qEmpower=Q.duration;p.heroState.qRank=rank;
        resetBasicAttack(p);computeStats(p,room);return true;
      case 'W':return eclipse(room,p,rank);
      case 'E':return blade(room,p,targetId,rank);
      case 'R':return flare(room,p,tx,ty,rank);
      default:return false;
    }
  },
  reset(p){p.heroMarks.clear();p.heroState.qEmpower=0;p.heroState.wBuff=0;},
  tick(room,p,dt){
    for(const key of ['qEmpower','wBuff'])p.heroState[key]=Math.max(0,state(p,key)-dt);
    for(const [id,expires] of p.heroMarks)if(expires<=room.time||!room.getUnit(id)?.alive)p.heroMarks.delete(id);
  },
  passive(p){return {cd:0,maxCd:0,active:p.heroMarks.size>0,stacks:p.heroMarks.size};},
  onAllyDamage(room,p,attacker,t,amount,sourceTag){
    if(amount<=0||attacker.id===p.id||attacker.team!==p.team||attacker.kind!=='player'||sourceTag==='leona_passive'||!t.alive||t.kind==='structure'||t.team===p.team)return;
    const expires=p.heroMarks.get(t.id);
    if(expires===undefined||expires<=room.time)return;
    p.heroMarks.delete(t.id);
    applyDamage(room,p,t,P.baseDamage+P.damagePerLevel*(p.level-1),'magic','leona_passive');
    room.emitEffect({kind:'hero_area',visual:'leona_p',x:t.x,y:t.y,radius:t.radius,color:GOLD},t.kind==='player'?{subjectId:t.id}:undefined);
  },
  modifyStats(p,stats){
    if(state(p,'qEmpower')>0)stats.range+=Q.bonusRange;
    if(state(p,'wBuff')>0){stats.armor+=state(p,'wResist');stats.mr+=state(p,'wResist');}
  },
  onAttack(room,p,target){
    if(state(p,'qEmpower')<=0||target.kind==='structure')return;
    const rank=state(p,'qRank');
    p.heroState.qEmpower=0;
    return {onHit:t=>{
      if(t.kind==='structure'||!t.alive)return;
      hit(room,p,t,Q.damage[rank]);
      room.emitEffect({kind:'hero_area',visual:'leona_q',x:t.x,y:t.y,radius:t.radius,color:GOLD},t.kind==='player'?{subjectId:t.id}:undefined);
      if(t.alive)applyCC(room,t,'stun',Q.stunDuration,0,p.id);
    }};
  },
  skillState(p,skill){
    const timer=skill==='Q'?state(p,'qEmpower'):skill==='W'?state(p,'wBuff'):0;
    return timer>0&&p.alive?{active:true,activeTimer:timer,activeDuration:skill==='Q'?Q.duration:p.heroState.wBuffDuration??W.duration}:{};
  },
};
