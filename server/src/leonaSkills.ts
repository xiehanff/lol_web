import leona from './config/leona.json' with { type:'json' };
import {applyCC,applyDamage,computeStats,resetBasicAttack} from './combat.js';
import type {HeroKit} from './heroKit.js';
import {addZone,beginCast,dashToTarget,direction,enemiesInRadius,findZone,groundPoint,launchLine} from './heroRuntime.js';
import type {CombatUnit,GameRoomContext,PlayerEntity} from './types.js';
import {isUntargetable} from './heroKits.js';
import {cancelFollow,captureFollowEpoch,isFollowEpochCurrent,noteSkillHit} from './skillFollow.js';

const {P:{params:P},Q:{params:Q},W:{params:W},E:{params:E},R:{params:R}}=leona.skills;
const GOLD='#f8cb5a';
const state=(p:PlayerEntity,k:string)=>p.heroState[k]??0;
function mark(room:GameRoomContext,p:PlayerEntity,t:CombatUnit){
  if(p.alive&&t.alive&&t.kind!=='structure'&&t.team!==p.team)p.heroMarks.set(t.id,room.time+P.duration);
}
function hit(room:GameRoomContext,p:PlayerEntity,t:CombatUnit,damage:number){
  const life=p.heroState;
  if(applyDamage(room,p,t,damage,'magic','skill')>0&&p.alive&&p.heroState===life)mark(room,p,t);
}
function eclipse(room:GameRoomContext,p:PlayerEntity,rank:number):boolean{
  if(findZone(room,p,'leona_w')||!beginCast(p,'W',W.mana,W.cd[rank]))return false;
  p.heroState.wResist=W.resist[rank];p.heroState.wBuff=W.duration;p.heroState.wBuffDuration=W.duration;
  computeStats(p,room);
  const initialState=p.heroState;
  const current=()=>p.alive&&p.heroState===initialState&&room.getUnit(p.id)===p;
  addZone(room,p,{
    x:p.x,y:p.y,radius:W.radius,duration:W.duration,visual:'leona_w',visibility:'owner',cancelWhenOwnerReset:true,
    onTick:()=>{const zone=findZone(room,p,'leona_w');if(zone){zone.x=p.x;zone.y=p.y;}},
    onEnd:()=>{
      if(!current())return;
      const victims=enemiesInRadius(room,p,p.x,p.y,W.radius);
      if(victims.length>0){p.heroState.wBuff=W.extendDuration;p.heroState.wBuffDuration=W.extendDuration;}
      room.emitEffect({kind:'hero_area',visual:'leona_w',x:p.x,y:p.y,radius:W.radius,color:GOLD});
      for(const t of victims){if(!current())return;hit(room,p,t,W.damage[rank]);}
      if(current())computeStats(p,room);
    },
  });
  return true;
}
// E's committed projectile may outlive the last hit's position. Permit the
// complete collision envelope (including a legitimate edge hit), not an
// unbounded chase after a blink or into fog.
const bladeReach=E.range+E.corridorRadius;
type BladeDash={dash:NonNullable<PlayerEntity['dash']>;targetId:string;epoch:number|null};
const bladeDashes=new WeakMap<PlayerEntity,BladeDash>();
function clearBladeOrder(p:PlayerEntity,id:string,hidden:boolean,epoch:number|null){
  const sameFollow=isFollowEpochCurrent(p,epoch);
  if(p.attackTargetId===id&&(hidden||sameFollow)){
    p.attackTargetId=null;p.resumeAttackOnlyInRange=false;
    p.moveTarget=p.attackMoveTarget?{...p.attackMoveTarget}:null;
    p.aaWindup=0;p.aaWindupTargetId=null;p.aaEmpoweredSnapshot=false;
    cancelFollow(p);
  }else if(sameFollow)cancelFollow(p);
  if(hidden&&p.pendingCast?.targetId===id){p.pendingCast=null;p.moveTarget=null;}
}
function tickBladeDash(room:GameRoomContext,p:PlayerEntity,dt:number){
  const track=bladeDashes.get(p);if(!track)return;
  const d=p.dash;
  if(d!==track.dash){bladeDashes.delete(p);return;}
  const t=room.getUnit(track.targetId);
  const hidden=!t?.alive||t.kind!=='player'||isUntargetable(t)||!room.isEnemyVisibleToTeam(t,p.team);
  const outside=!hidden&&Math.hypot(t.x-d.startX,t.y-d.startY)>bladeReach+t.radius;
  const remaining=bladeReach-d.traveled;
  if(hidden||outside||remaining<=1e-6){
    bladeDashes.delete(p);p.dash=null;
    if(p.anim==='dash'){p.anim='idle';p.animTimer=0;}
    clearBladeOrder(p,track.targetId,hidden,track.epoch);
    return;
  }
  // The common targeted dash advances up to speed*dt. Clamp only its final
  // step to the remaining maximum; ordinary arrivals retain the same speed.
  if(dt>0)d.speed=Math.min(E.dashSpeed,remaining/dt);
}
function blade(room:GameRoomContext,p:PlayerEntity,tx:number,ty:number,rank:number):boolean{
  if(!beginCast(p,'E',E.mana,E.cd[rank],E.castSeconds))return false;
  resetBasicAttack(p);
  p.facing=direction(p,tx,ty).angle;
  const life=p.heroState;
  let last:string|undefined;
  launchLine(room,p,{
    tx,ty,range:E.range,radius:E.corridorRadius,speed:E.speed,visual:'leona_e',cancelWhenOwnerReset:true,
    onHit:t=>{
      hit(room,p,t,E.damage[rank]);
      if(t.kind==='player')last=t.id;
    },
    onEnd:()=>{
      if(!p.alive||p.heroState!==life||!last)return;
      const t=room.getUnit(last);
      if(!t?.alive||t.kind!=='player'||t.team===p.team||isUntargetable(t))return;
      applyCC(room,t,'root',E.rootDuration,0,p.id);
      if(!room.isEnemyVisibleToTeam(t,p.team)){clearBladeOrder(p,t.id,true,null);return;}
      if(Math.hypot(t.x-p.x,t.y-p.y)>bladeReach+t.radius){
        if(noteSkillHit(room,p,t,true))clearBladeOrder(p,t.id,false,captureFollowEpoch(p));
        return;
      }
      if(!p.alive||p.heroState!==life||p.dash||p.rootRemaining>0||p.ccHardRemaining>0||p.charm||p.knockback)return;
      const follow=noteSkillHit(room,p,t,true),epoch=follow?captureFollowEpoch(p):null;
      const orders={moveTarget:p.moveTarget,attackTargetId:p.attackTargetId,attackMoveTarget:p.attackMoveTarget,
        pendingCast:p.pendingCast,resumeAttackOnlyInRange:p.resumeAttackOnlyInRange};
      dashToTarget(room,p,t,E.dashSpeed,()=>{});
      if(p.dash)bladeDashes.set(p,{dash:p.dash,targetId:t.id,epoch});
      // Finish the committed dash without overriding a newer manual order.
      if(!follow)Object.assign(p,orders);
    },
  });
  return true;
}
function flare(room:GameRoomContext,p:PlayerEntity,tx:number,ty:number,rank:number):boolean{
  if(!beginCast(p,'R',R.mana,R.cd[rank],R.castSeconds))return false;
  p.facing=direction(p,tx,ty).angle;
  const {x,y}=groundPoint(room,p,tx,ty,R.range);
  const initialState=p.heroState;
  const current=()=>p.alive&&p.heroState===initialState&&room.getUnit(p.id)===p;
  addZone(room,p,{x,y,radius:R.innerRadius,duration:R.delay,visual:'leona_r_center',cancelWhenOwnerReset:true});
  addZone(room,p,{x,y,radius:R.radius,duration:R.delay,visual:'leona_r',cancelWhenOwnerReset:true,onEnd:()=>{
    if(!current())return;
    room.emitEffect({kind:'hero_area',visual:'leona_r',x,y,radius:R.radius,color:GOLD});
    room.emitEffect({kind:'hero_area',visual:'leona_r',x,y,radius:R.innerRadius,color:'#fff6c8'});
    for(const t of enemiesInRadius(room,p,x,y,R.radius)){
      if(!current())return;
      hit(room,p,t,R.damage[rank]);
      if(!current())return;
      if(!t.alive)continue;
      if(Math.hypot(t.x-x,t.y-y)<=R.innerRadius+t.radius)applyCC(room,t,'stun',R.stunDuration,0,p.id);
      else applyCC(room,t,'slow',R.slowDuration,R.slowPct,p.id);
    }
  }});
  return true;
}
export const leonaKit:HeroKit={
  cast(room,p,skill,tx,ty,rank){
    switch(skill){
      case 'Q':
        if(state(p,'qEmpower')>0||!beginCast(p,'Q',Q.mana,Q.cd[rank]))return false;
        p.heroState.qEmpower=Q.duration;p.heroState.qRank=rank;
        resetBasicAttack(p);computeStats(p,room);return true;
      case 'W':return eclipse(room,p,rank);
      case 'E':return blade(room,p,tx,ty,rank);
      case 'R':return flare(room,p,tx,ty,rank);
      default:return false;
    }
  },
  reset(p){bladeDashes.delete(p);p.heroMarks.clear();p.heroState.qEmpower=0;p.heroState.wBuff=0;},
  tick(room,p,dt){
    tickBladeDash(room,p,dt);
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
