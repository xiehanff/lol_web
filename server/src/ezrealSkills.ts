import config from './config/ezreal.json' with {type:'json'};
import type {HeroKit} from './heroKit.js';
import type {CombatUnit,GameRoomContext,PlayerEntity} from './types.js';
import type {SkillKey} from './protocol.js';
import {applyDamage,computeStats,getStructureInvulnerable} from './combat.js';
import {beginCast,direction,enemiesInRadius,launchHoming,launchLine} from './heroRuntime.js';
import {sweepTerrain} from './physics.js';
import {markPositionDiscontinuity} from './positionDiscontinuity.js';
import {isUntargetable} from './heroKits.js';
import {setInstantArtCast} from './instantArtCast.js';
import {withSkillFollow} from './skillFollow.js';
const {P:{params:P},Q:{params:Q},W:{params:W},E:{params:E},R:{params:R}}=config.skills;
const GOLD='#ffe09a',BLUE='#88f1ff',markKey=(id:string)=>'ezrealMark:'+id;
function current(p:PlayerEntity,life:PlayerEntity['heroState']){return p.alive&&p.heroState===life;}
function passive(room:GameRoomContext,p:PlayerEntity,life=p.heroState){
  if(!current(p,life))return;
  life.ezrealStacks=Math.min(P.maxStacks,(life.ezrealStacks??0)+1);
  life.ezrealPassiveTimer=P.duration;computeStats(p,room);
}
function burst(room:GameRoomContext,p:PlayerEntity,t:CombatUnit,visual:string,color=GOLD){
  room.emitEffect({kind:'hero_area',visual,x:t.x,y:t.y,radius:t.radius+10,color},t.kind==='player'?{subjectId:t.id}:undefined);
}
function marked(room:GameRoomContext,p:PlayerEntity,t:CombatUnit){
  return t.alive&&(p.heroMarks.get(t.id)??0)>room.time;
}
function detonate(room:GameRoomContext,p:PlayerEntity,t:CombatUnit,life:PlayerEntity['heroState'],refund?:number){
  // Callers already confirmed a valid hit (including shield absorption).
  // A lethal triggering hit still consumes the mark; never damage a corpse.
  if(!current(p,life)||(p.heroMarks.get(t.id)??0)<=room.time)return;
  const amount=life[markKey(t.id)];
  p.heroMarks.delete(t.id);delete life[markKey(t.id)];
  if(t.alive)applyDamage(room,p,t,amount,'magic','skill');
  burst(room,p,t,'ezreal_w_burst');
  if(refund!==undefined&&current(p,life))p.mp=Math.min(p.stats.maxMp,p.mp+refund+W.bonusMana);
}
function hit(room:GameRoomContext,p:PlayerEntity,t:CombatUnit,amount:number,type:'physical'|'magic',life:PlayerEntity['heroState'],refund:number,visual:string){
  const dealt=applyDamage(room,p,t,amount,type,'skill');
  if(dealt<=0)return false;
  burst(room,p,t,visual,type==='physical'?BLUE:GOLD);
  passive(room,p,life);detonate(room,p,t,life,refund);return true;
}
function beginWindup(p:PlayerEntity,skill:SkillKey,tx:number,ty:number,rank:number){
  const s=config.skills[skill].params;
  const mana=Array.isArray(s.mana)?s.mana[rank]:s.mana;
  if(!('castSeconds' in s)||!beginCast(p,skill,mana,s.cd[rank],s.castSeconds))return false;
  const a=direction(p,tx,ty).angle;
  p.facing=a;p.heroState.ezrealWindup=s.castSeconds;p.heroState.ezrealAngle=a;p.heroState.ezrealRank=rank;
  p.heroState.ezrealAimDistance=Math.hypot(tx-p.x,ty-p.y);
  p.heroState.ezrealSkill=skill==='Q'?1:skill==='W'?2:3;
  return true;
}
function fire(room:GameRoomContext,p:PlayerEntity){
  const life=p.heroState,rank=life.ezrealRank,a=life.ezrealAngle,skill=life.ezrealSkill;
  life.ezrealSkill=0;
  const aim={tx:p.x+Math.cos(a),ty:p.y+Math.sin(a)};
  setInstantArtCast(room,p,skill===1?'Q':skill===2?'W':'R',{x:aim.tx,y:aim.ty});
  if(skill===1){
    const amount=Q.damage[rank]+Q.adRatio*p.stats.ad;
    launchLine(room,p,{...aim,aimDistance:life.ezrealAimDistance,range:Q.range,radius:Q.corridorRadius,speed:Q.speed,visual:'ezreal_q',maxHits:1,
      onHit(t){if(hit(room,p,t,amount,'physical',life,Q.mana[rank],'ezreal_q_hit')&&current(p,life))
        for(const key of ['Q','W','E','R'] as const)p.cooldowns[key]=Math.max(0,p.cooldowns[key]-Q.refund);}});
  }else if(skill===2){
    const amount=W.damage[rank]+W.bonusAdRatio*p.stats.bonusAd;
    launchLine(room,p,{...aim,aimDistance:life.ezrealAimDistance,range:W.range,radius:W.corridorRadius,speed:W.speed,visual:'ezreal_w',maxHits:1,championsOnly:true,includeStructures:true,
      onHit(t){if(!current(p,life)||t.kind==='minion'||t.kind==='structure'&&getStructureInvulnerable(room,t))return;
        p.heroMarks.set(t.id,room.time+W.duration);life[markKey(t.id)]=amount;passive(room,p,life);burst(room,p,t,'ezreal_w_mark');}});
  }else if(skill===3){
    const amount=R.damage[rank]+R.bonusAdRatio*p.stats.bonusAd;
    launchLine(room,p,{...aim,aimDistance:life.ezrealAimDistance,range:R.range,radius:R.corridorRadius,speed:R.speed,visual:'ezreal_r',
      onHit(t){hit(room,p,t,amount*(t.kind==='minion'?R.minionRatio:1),'magic',life,R.mana,'ezreal_r_hit');}});
  }
}
function blink(room:GameRoomContext,p:PlayerEntity,tx:number,ty:number,rank:number){
  const a=direction(p,tx,ty),distance=sweepTerrain(room,p.x,p.y,a.dx,a.dy,Math.min(E.range,Math.hypot(tx-p.x,ty-p.y)),p.radius);
  if(distance<=.001||!beginCast(p,'E',E.mana,E.cd[rank],E.castSeconds))return false;
  const old={x:p.x,y:p.y};markPositionDiscontinuity(p);p.x+=a.dx*distance;p.y+=a.dy*distance;p.facing=a.angle;
  p.moveTarget=null;p.attackMoveTarget=null;p.attackTargetId=null;p.pendingCast=null;p.aaWindup=0;p.aaWindupTargetId=null;
  for(const pos of [old,p])room.emitEffect({kind:'hero_area',visual:'ezreal_e_blink',x:pos.x,y:pos.y,radius:p.radius+10,color:BLUE},{subjectId:p.id});
  const nearest=enemiesInRadius(room,p,p.x,p.y,E.boltRange).filter(t=>t.kind!=='player'||!isUntargetable(t)&&room.isEnemyVisibleToTeam(t,p.team))
    .sort((a,b)=>Number(marked(room,p,b))-Number(marked(room,p,a))||Math.hypot(a.x-p.x,a.y-p.y)-Math.hypot(b.x-p.x,b.y-p.y))[0];
  if(nearest){
    const life=p.heroState;setInstantArtCast(room,p,'E',nearest);
    launchHoming(room,p,nearest,{visual:'ezreal_e',speed:E.speed,radius:E.radius,damage:E.damage[rank]+E.bonusAdRatio*p.stats.bonusAd,dmgType:'magic',
      onHit(t,dealt){if(dealt>0){burst(room,p,t,'ezreal_e_hit');passive(room,p,life);detonate(room,p,t,life,E.mana);}}});
  }
  return true;
}
function interruptWindup(p:PlayerEntity):void{
  const s=p.heroState;
  if((s.ezrealWindup??0)<=0)return;
  s.ezrealWindup=0;s.ezrealSkill=0;
  if(p.anim==='cast'&&p.castSkill!=='E'){
    p.anim='idle';p.animTimer=0;p.castSkill=undefined;
  }
}
export const ezrealKit:HeroKit={
  onCastInterrupted(_room,p){interruptWindup(p);},
  cast(room,p,skill,tx,ty,rank){
    if((p.heroState.ezrealWindup??0)>0)return false;
    return skill==='E'?blink(room,p,tx,ty,rank):beginWindup(p,skill,tx,ty,rank);
  },
  tick(room,p,dt){
    const s=p.heroState;
    s.ezrealPassiveTimer=Math.max(0,(s.ezrealPassiveTimer??0)-dt);
    if(s.ezrealPassiveTimer===0&&s.ezrealStacks){s.ezrealStacks=0;computeStats(p,room);}
    for(const [id,until] of p.heroMarks)if(until<=room.time||!room.getUnit(id)?.alive){p.heroMarks.delete(id);delete s[markKey(id)];}
    if((s.ezrealWindup??0)<=0)return;
    if(!p.alive||p.ccHardRemaining>0||p.silenceRemaining>0||p.charm||p.knockback){interruptWindup(p);return;}
    s.ezrealWindup=Math.max(0,s.ezrealWindup-dt);
    if(s.ezrealWindup<=1e-8){
      s.ezrealWindup=0;withSkillFollow(p,s.ezrealSkill===1?'Q':s.ezrealSkill===2?'W':'R',()=>fire(room,p));
    }
  },
  modifyStats(p,stats){stats.as*=1+(p.heroState.ezrealStacks??0)*P.asPerStack;},
  passive(p){const stacks=p.heroState.ezrealStacks??0;return {cd:0,maxCd:0,active:stacks>0,stacks,maxStacks:P.maxStacks,timer:p.heroState.ezrealPassiveTimer??0};},
  canAttack(p){return !(p.heroState.ezrealWindup>0);},
  onAttack(){return {visual:'ezreal_aa'};},
  onAttackHit(room,p,t){detonate(room,p,t,p.heroState);},
};
