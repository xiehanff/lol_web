import config from './config/janna.json' with {type:'json'};
import type {HeroKit} from './heroKit.js';
import type {GameRoomContext,PlayerEntity,CombatUnit} from './types.js';
import {applyCC,applyDamage,applyHeal,computeStats} from './combat.js';
import {startKnockback} from './skillDashes.js';
import {addZone,beginCast,direction,enemiesInRadius,enemyTarget,findZone,launchHoming,launchLine,removeZone,removeZoneById} from './heroRuntime.js';
import {setInstantArtCast} from './instantArtCast.js';
import {cancelFollow} from './skillFollow.js';
import {recordControlContribution} from './growthRewards.js';
import {KILL_ASSIST_WINDOW} from './champions.js';

const {Q:{params:Q},W:{params:W},E:{params:E},R:{params:R}}=config.skills;
const WIND='#a4f6ef',CHARGE='janna_q_charge',MONSOON='janna_r';
const activeQ=(p:PlayerEntity)=> (p.heroState.jannaQ??0)>0;
const activeR=(p:PlayerEntity)=> (p.heroState.jannaR??0)>0;
const lerp=(a:number,b:number,t:number)=>a+(b-a)*t;

function tornado(room:GameRoomContext,p:PlayerEntity,rank:number,origin:{x:number;y:number},angle:number,ratio:number){
  const range=lerp(Q.minRange,Q.range,ratio);
  const damage=Q.damage[rank]+Q.chargeDamage[rank]*ratio;
  const stun=lerp(Q.knockupMin,Q.knockupMax,ratio);
  p.heroState.jannaQ=0;
  setInstantArtCast(room,p,'Q',{x:p.x+Math.cos(angle),y:p.y+Math.sin(angle)});
  launchLine(room,p,{startX:origin.x,startY:origin.y,tx:origin.x+Math.cos(angle)*range,ty:origin.y+Math.sin(angle)*range,
    range,radius:Q.corridorRadius,speed:lerp(Q.speedMin,Q.speedMax,ratio),visual:'janna_q',cancelWhenOwnerReset:true,
    // A tornado isn't a conventional blockable missile; enemies can sidestep it.
    blockable:false,onHit(t){
      applyDamage(room,p,t,damage,'magic','skill');
      if(t.alive)applyCC(room,t,'knockup',stun,0,p.id);
      room.emitEffect({kind:'hero_area',visual:'janna_q_hit',x:t.x,y:t.y,radius:t.radius+12,color:WIND},t.kind==='player'?{subjectId:t.id}:undefined);
    }});
}
function castQ(room:GameRoomContext,p:PlayerEntity,tx:number,ty:number,rank:number):boolean{
  const old=findZone(room,p,CHARGE);
  if(old&&activeQ(p)){
    const ratio=Math.max(0,Math.min(1,1-old.remaining/Q.chargeDuration));
    removeZone(room,p,CHARGE);tornado(room,p,p.heroState.jannaQRank??rank,old,old.angle??p.facing,ratio);return true;
  }
  if(!beginCast(p,'Q',Q.mana[rank],Q.cd[rank]))return false;
  const angle=direction(p,tx,ty).angle,origin={x:p.x,y:p.y},life=p.heroState;
  p.heroState.jannaQ=Q.chargeDuration;p.heroState.jannaQRank=rank;
  setInstantArtCast(room,p,'Q',{x:tx,y:ty});
  addZone(room,p,{...origin,radius:Q.corridorRadius,duration:Q.chargeDuration,visual:CHARGE,angle,cancelWhenOwnerReset:true,
    onTick(dt){if(p.heroState===life)p.heroState.jannaQ=Math.max(0,p.heroState.jannaQ-dt);},
    onEnd(){if(p.alive&&p.heroState===life)tornado(room,p,rank,origin,angle,1);}});
  return true;
}
function castW(room:GameRoomContext,p:PlayerEntity,rank:number,id?:string):boolean{
  if(p.cooldowns.W>0||p.mp<W.mana[rank])return false;
  const t=enemyTarget(room,p,id,W.range,'W');if(!t||!beginCast(p,'W',W.mana[rank],W.cd[rank]))return false;
  setInstantArtCast(room,p,'W',t);
  launchHoming(room,p,t,{speed:W.speed,radius:W.radius,visual:'janna_w',damage:W.damage[rank],dmgType:'magic',
    onHit(hit){if(hit.alive)applyCC(room,hit,'slow',W.slowDuration,W.slowPct[rank],p.id);}});
  return true;
}
function castE(room:GameRoomContext,p:PlayerEntity,rank:number,id?:string):boolean{
  const t=id?room.getUnit(id):p;
  if(t?.kind!=='player'||!t.alive||t.team!==p.team||Math.hypot(t.x-p.x,t.y-p.y)>E.range+t.radius)return false;
  if(!beginCast(p,'E',E.mana[rank],E.cd[rank]))return false;
  setInstantArtCast(room,p,'E',t);
  t.shields=t.shields.filter(s=>s.attackBonus===undefined||s.contributorId!==p.id);
  t.shields.push({source:'other',amount:E.shield[rank],remaining:E.duration,contributorId:p.id,attackBonus:E.bonusAd[rank]});
  computeStats(t,room);
  room.emitEffect({kind:'hero_area',visual:'janna_e',x:t.x,y:t.y,radius:t.radius+15,color:WIND},{subjectId:t.id});
  return true;
}
const stopR=(p:PlayerEntity)=>{p.heroState.jannaR=0;if(p.castSkill==='R'){p.anim='idle';p.animTimer=0;p.castSkill=undefined;}};
function interrupted(p:PlayerEntity,origin:{x:number;y:number}){
  return !activeR(p)||!p.alive||p.ccHardRemaining>0||p.silenceRemaining>0||!!p.charm||!!p.knockback||!!p.dash||
    Math.hypot(p.x-origin.x,p.y-origin.y)>5;
}
function pushAway(room:GameRoomContext,p:PlayerEntity,t:CombatUnit){
  if(applyCC(room,t,'knockback',R.knockDistance/R.knockSpeed,0,p.id))
    startKnockback(room,t,p.x,p.y,R.knockDistance,false,0,p.id,R.knockSpeed);
}
function castR(room:GameRoomContext,p:PlayerEntity,rank:number):boolean{
  if(!beginCast(p,'R',R.mana,R.cd[rank],R.duration))return false;
  // Cancelling and recasting can occur within the same simulation tick.
  // Remove the cancelled zone before installing a new, independently scoped channel.
  removeZone(room,p,MONSOON);
  cancelFollow(p);p.moveTarget=null;p.attackTargetId=null;p.attackMoveTarget=null;p.pendingCast=null;
  const life=p.heroState,channel=(life.jannaRChannel??0)+1;life.jannaRChannel=channel;
  const current=()=>p.heroState===life&&life.jannaRChannel===channel;
  p.heroState.jannaR=R.duration;const origin={x:p.x,y:p.y};let timer=0,done=0;
  for(const t of enemiesInRadius(room,p,p.x,p.y,R.range))pushAway(room,p,t);
  room.emitEffect({kind:'hero_area',visual:'janna_r_start',...origin,radius:R.range,color:WIND});
  const zoneId=addZone(room,p,{...origin,radius:R.range,duration:R.duration,visual:MONSOON,cancelWhenOwnerReset:true,
    onTick(dt){
      if(!current()){removeZoneById(room,p,zoneId);return;}
      if(interrupted(p,origin)){stopR(p);removeZoneById(room,p,zoneId);return;}
      timer+=dt;p.heroState.jannaR=Math.max(0,p.heroState.jannaR-dt);
      while(done<R.duration/R.tickSeconds&&timer+1e-8>=(done+1)*R.tickSeconds){
        done++;
        for(const t of room.players.values())if(t.joined&&t.alive&&t.team===p.team&&Math.hypot(t.x-origin.x,t.y-origin.y)<=R.range+t.radius)
          {
            const before=t.hp;applyHeal(room,t,R.healPerTick[rank]*(1+p.stats.skillAmpPct));
            if(t!==p&&t.hp>before)for(const [id,at] of t.recentVictimsDamaged){
              const enemy=room.getUnit(id);if(enemy?.alive&&room.time-at<=KILL_ASSIST_WINDOW)recordControlContribution(room,enemy,p.id);
            }
          }
      }
    },onEnd(){if(current())stopR(p);}});
  return true;
}
export const jannaKit:HeroKit={
  cast(room,p,skill,tx,ty,rank,id){
    if(activeR(p))return false;
    switch(skill){
      case 'Q':return castQ(room,p,tx,ty,rank);
      case 'W':return castW(room,p,rank,id);
      case 'E':return castE(room,p,rank,id);
      case 'R':return castR(room,p,rank);
    }
  },
  onAttack(){return {visual:'janna_aa'};},
  passive(p){return {cd:0,maxCd:0,active:p.alive};},
  modifyStats(p,stats){if(p.ranks.W>0&&p.cooldowns.W<=0)stats.ms*=1+W.moveSpeedPct[p.ranks.W-1];},
  canMove(p){return !activeR(p);},canAttack(p){return !activeR(p);},
  onOrder(p){if(activeR(p))stopR(p);},
  onLeaveCombat(room,p){removeZone(room,p,CHARGE);removeZone(room,p,MONSOON);stopR(p);p.heroState.jannaQ=0;},
  skillState(p,skill){
    if(skill==='Q'&&activeQ(p))return {active:true,activeTimer:p.heroState.jannaQ,activeDuration:Q.chargeDuration,cd:0,manaCost:0,geometry:{kind:'line',range:lerp(Q.minRange,Q.range,Math.max(0,Math.min(1,1-p.heroState.jannaQ/Q.chargeDuration))),corridorRadius:Q.corridorRadius}};
    if(skill==='R'&&activeR(p))return {active:true,activeTimer:p.heroState.jannaR,activeDuration:R.duration};
    return {};
  }
};
