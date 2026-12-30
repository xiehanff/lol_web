import {setInstantArtCast} from './instantArtCast.js';
import config from './config/morgana.json' with { type:'json' };
import type { HeroKit } from './heroKit.js';
import type { CombatUnit, GameRoomContext, PlayerEntity } from './types.js';
import { applyCC, applyDamage, applyHeal, hasControlShield } from './combat.js';
import {
  addMagicShield, addZone, beginCast, direction, enemiesInRadius, findZone,
  groundPoint, launchLine, removeZone,
} from './heroRuntime.js';

const {P:{params:P},Q:{params:Q},W:{params:W},E:{params:E},R:{params:R}}=config.skills;
const DARK='#9b6be1';
const CHAINS='morgana_r';

// Only HP lost to this individual magic spell feeds Soul Siphon. The damage
// hook fires before death rewards or other heroes' triggered damage callbacks.
function damage(room:GameRoomContext,p:PlayerEntity,t:CombatUnit,amount:number):void{
  if(!p.alive||!t.alive||t.team===p.team||t.kind==='structure')return;
  let healthDamage=0;
  applyDamage(room,p,t,amount,'magic','skill',false,actual=>{healthDamage=actual;});
  if(!p.alive||healthDamage<=0||!(t.kind==='player'||t.kind==='minion'&&(t.minionType==='cannon'||t.minionType==='super')))return;
  applyHeal(room,p,healthDamage*P.healRatio);
  p.cooldowns.W=Math.max(0,p.cooldowns.W*(1-P.wRefundPct));
  room.emitEffect({kind:'hero_area',visual:'morgana_p',x:p.x,y:p.y,radius:p.radius,color:DARK},{subjectId:p.id});
}

function bind(room:GameRoomContext,p:PlayerEntity,tx:number,ty:number,rank:number):boolean{
  if(!beginCast(p,'Q',Q.mana,Q.cd[rank],Q.castSeconds))return false;
  p.facing=direction(p,tx,ty).angle;
  launchLine(room,p,{
    tx,ty,range:Q.range,radius:Q.corridorRadius,speed:Q.missileSpeed,maxHits:Q.maxHits,
    visual:'morgana_q',cancelWhenOwnerReset:true,
    onHit:t=>{
      damage(room,p,t,Q.damage[rank]);
      room.emitEffect({kind:'hero_area',visual:'morgana_q',x:t.x,y:t.y,radius:t.radius,color:DARK},t.kind==='player'?{subjectId:t.id}:undefined);
      if(t.alive)applyCC(room,t,'root',Q.rootDuration[rank],0,p.id);
    },
  });
  return true;
}

function torment(room:GameRoomContext,p:PlayerEntity,tx:number,ty:number,rank:number):boolean{
  if(!beginCast(p,'W',W.mana[rank],W.cd[rank],W.castSeconds))return false;
  const {x,y}=groundPoint(room,p,tx,ty,W.range);
  p.facing=direction(p,tx,ty).angle;
  const castState=p.heroState;
  let pending=0,elapsed=0;
  const nextSlow=new Map<string,number>();
  addZone(room,p,{
    x,y,radius:W.radius,duration:W.duration,visual:'morgana_w',cancelWhenOwnerReset:true,
    onTick:dt=>{
      if(!p.alive||p.heroState!==castState)return;
      pending+=dt;elapsed+=dt;
      while(W.tickSeconds>0&&pending+1e-9>=W.tickSeconds){
        pending=Math.max(0,pending-W.tickSeconds);
        for(const t of enemiesInRadius(room,p,x,y,W.radius)){
          if(t.kind==='structure'||!t.alive)continue;
          const maxHp=t.kind==='player'?t.stats.maxHp:t.maxHp;
          const missing=Math.max(0,Math.min(1,1-t.hp/maxHp));
          damage(room,p,t,W.damage[rank]*(1+W.maxMissingHpBonus*missing));
        }
        // A reflected effect can kill the caster on this very tick.
        if(!p.alive)break;
      }
      if(!p.alive)return;
      // Independent of the damage clock: entering a live pool slows on this
      // authoritative frame, not only at the next damage tick.
      const targets=enemiesInRadius(room,p,x,y,W.radius);
      const present=new Set(targets.map(t=>t.id));
      for(const id of nextSlow.keys())if(!present.has(id))nextSlow.delete(id);
      for(const t of targets){
        if(t.kind==='player'&&hasControlShield(t)){nextSlow.delete(t.id);continue;}
        if(elapsed+1e-9<(nextSlow.get(t.id)??0))continue;
        applyCC(room,t,'slow',W.slowDuration,W.slowPct,p.id);
        nextSlow.set(t.id,elapsed+W.slowRefreshSeconds);
      }
    },
  });
  return true;
}

function blackShield(room:GameRoomContext,p:PlayerEntity,rank:number,targetId?:string):boolean{
  const target=targetId?room.getUnit(targetId):p;
  if(target?.kind!=='player'||!target.alive||target.team!==p.team||
    Math.hypot(target.x-p.x,target.y-p.y)>E.range+target.radius)return false;
  if(!beginCast(p,'E',E.mana,E.cd[rank]))return false;
  setInstantArtCast(room,p,'E',target);
  addMagicShield(target,E.shield[rank],E.duration,p.id,true);
  room.emitEffect({kind:'hero_area',visual:'morgana_e',x:target.x,y:target.y,radius:target.radius,color:DARK},{subjectId:target.id});
  return true;
}

function linked(room:GameRoomContext,p:PlayerEntity,t:CombatUnit|null):t is PlayerEntity{
  return t?.kind==='player'&&t.alive&&t.team!==p.team&&
    Math.hypot(t.x-p.x,t.y-p.y)<=R.breakRadius+t.radius&&room.isEnemyVisibleToTeam(t,p.team);
}
function clearChains(room:GameRoomContext,p:PlayerEntity):void{
  removeZone(room,p,CHAINS);
  p.heroMarks.clear();
  p.heroState.morganaR=0;
}
function shackles(room:GameRoomContext,p:PlayerEntity,rank:number):boolean{
  if((p.heroState.morganaR??0)>0||!beginCast(p,'R',R.mana,R.cd[rank],R.castSeconds))return false;
  setInstantArtCast(room,p,'R');
  p.heroMarks.clear();
  const castState=p.heroState;
  const initial=enemiesInRadius(room,p,p.x,p.y,R.radius)
    .filter(t=>t.kind==='player'&&room.isEnemyVisibleToTeam(t,p.team));
  room.emitEffect({kind:'hero_area',visual:'morgana_r',x:p.x,y:p.y,radius:R.radius,color:DARK});
  for(const t of initial){
    if(!p.alive)break;
    damage(room,p,t,R.damage[rank]);
    if(p.alive&&p.heroState===castState&&linked(room,p,t)){
      p.heroMarks.set(t.id,room.time+R.duration);
      applyCC(room,t,'slow',R.slowDuration,R.slowPct,p.id);
    }
  }
  if(!p.alive||p.heroMarks.size===0)return true;
  const ids=[...p.heroMarks.keys()];
  castState.morganaR=R.duration;
  let slowTimer=0;
  addZone(room,p,{
    x:p.x,y:p.y,radius:R.breakRadius,duration:R.duration,visual:CHAINS,visibility:'owner',linkedTargetIds:ids,
    cancelWhenOwnerReset:true,
    onTick:dt=>{
      if(!p.alive||p.heroState!==castState)return;
      castState.morganaR=Math.max(0,castState.morganaR-dt);
      const z=findZone(room,p,CHAINS);if(z){z.x=p.x;z.y=p.y;}
      // Never reacquire a previously broken link, even if the target returns.
      slowTimer+=dt;
      const refresh=slowTimer+1e-9>=R.slowTickSeconds;
      if(refresh)slowTimer=Math.max(0,slowTimer-R.slowTickSeconds);
      for(const id of ids){
        const t=room.getUnit(id);
        if(!linked(room,p,t))p.heroMarks.delete(id);
        else if(refresh)applyCC(room,t,'slow',R.slowDuration,R.slowPct,p.id);
      }
      ids.splice(0,ids.length,...ids.filter(id=>p.heroMarks.has(id)));
      if(!ids.length)clearChains(room,p);
    },
    onEnd:()=>{
      if(!p.alive||p.heroState!==castState)return;
      const victims=ids.map(id=>room.getUnit(id)).filter(t=>linked(room,p,t));
      clearChains(room,p);
      for(const t of victims){
        if(!p.alive)break;
        damage(room,p,t,R.damage[rank]);
        if(t.alive)applyCC(room,t,'stun',R.stunDuration,0,p.id);
        room.emitEffect({kind:'hero_line',visual:'morgana_r',x:p.x,y:p.y,x2:t.x,y2:t.y,radius:t.radius,color:'#e4baff'});
      }
    },
  });
  return true;
}

export const morganaKit:HeroKit={
  cast(room,p,skill,tx,ty,rank,targetId){
    switch(skill){
      case 'Q':return bind(room,p,tx,ty,rank);
      case 'W':return torment(room,p,tx,ty,rank);
      case 'E':return blackShield(room,p,rank,targetId);
      case 'R':return shackles(room,p,rank);
      default:return false;
    }
  },
  reset(p){p.heroMarks.clear();p.heroState.morganaR=0;},
  onLeaveCombat(room,p){clearChains(room,p);},
  passive(p){return {cd:0,maxCd:0,active:p.alive};},
  modifyStats(p,stats){if((p.heroState.morganaR??0)>0&&p.heroMarks.size>0)stats.ms*=1+R.moveSpeedPct;},
  skillState(p,skill){
    const remaining=p.heroState.morganaR??0;
    return skill==='R'&&p.alive&&remaining>0&&p.heroMarks.size>0?{active:true,activeTimer:remaining,activeDuration:R.duration}:{};
  },
};
