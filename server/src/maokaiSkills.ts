import {markPositionDiscontinuity,positionDiscontinuityEpoch} from './positionDiscontinuity.js';
import maokai from './config/maokai.json' with { type:'json' };
import {applyCC,applyDamage,resetBasicAttack} from './combat.js';
import { BUSHES, BRIDGE_LEFT, BRIDGE_RIGHT, BRIDGE_TOP, BRIDGE_BOTTOM, LANE_Y } from './constants.js';
import type {HeroKit} from './heroKit.js';
import {addZone,beginCast,dashToTarget,direction,enemiesInRadius,enemyTarget,findZone,groundPoint,launchLine,lineTargets,removeZoneById} from './heroRuntime.js';
import {startKnockback} from './skillDashes.js';
import type {CombatUnit,GameRoomContext,PlayerEntity} from './types.js';

const {P:{params:P},Q:{params:Q},W:{params:W},E:{params:E},R:{params:R}}=maokai.skills;
const TREE='#a3ce83';
const passiveCd=(p:PlayerEntity)=>p.heroState.sapCooldown??0;

const SLAM_WINDUP='maokai_q_windup';
const windingUp=(p:PlayerEntity)=>(p.heroState.maokaiQWindup??0)>0;
/** Successful hard control/silence must cancel even when shorter than a
 * simulation tick; never rely solely on the remaining CC timer. */
export function interruptMaokaiQ(room:GameRoomContext,p:PlayerEntity):void{
  if(p.championId!=='maokai'||!windingUp(p))return;
  const zone=findZone(room,p,SLAM_WINDUP);
  if(zone)removeZoneById(room,p,zone.id);
  delete p.heroState.maokaiQWindup;
  if(p.anim==='cast'&&p.castSkill==='Q'){
    p.anim='idle';p.animTimer=0;p.castSkill=undefined;
  }
}
function slam(room:GameRoomContext,p:PlayerEntity,tx:number,ty:number,rank:number):boolean{
  if(!beginCast(p,'Q',Q.mana,Q.cd[rank],Q.castSeconds))return false;
  const d=direction(p,tx,ty);p.facing=d.angle;
  const state=p.heroState,epoch=positionDiscontinuityEpoch(p);
  state.maokaiQWindup=1;
  const interrupted=()=>!p.alive||p.heroState!==state||room.getUnit(p.id)!==p||
    positionDiscontinuityEpoch(p)!==epoch||p.ccHardRemaining>0||p.silenceRemaining>0||!!p.charm||!!p.knockback;
  const id=addZone(room,p,{x:p.x,y:p.y,radius:0,duration:Q.castSeconds,visual:SLAM_WINDUP,visibility:'internal',cancelWhenOwnerReset:true,
    onTick(){
      if(!interrupted())return;
      if(p.heroState===state)interruptMaokaiQ(room,p);
      else removeZoneById(room,p,id);
    },
    onEnd(){
      if(interrupted()){
        if(p.heroState===state)interruptMaokaiQ(room,p);
        return;
      }
      delete state.maokaiQWindup;
      resetBasicAttack(p);
      slamImpact(room,p,p.x,p.y,d,rank);
    },
  });
  return true;
}
function slamImpact(room:GameRoomContext,p:PlayerEntity,x:number,y:number,d:ReturnType<typeof direction>,rank:number):void{
  const origin={...p,x,y};
  const close=enemiesInRadius(room,p,x,y,Q.closeRadius);
  const victims=new Map([...close,...lineTargets(room,origin,x+d.dx*Q.range,y+d.dy*Q.range,Q.range,Q.corridorRadius)].map(t=>[t.id,t]));
  room.emitEffect({kind:'hero_line',visual:'maokai_q',x,y,x2:x+d.dx*Q.range,y2:y+d.dy*Q.range,radius:Q.corridorRadius,color:TREE});
  room.emitEffect({kind:'hero_area',visual:'maokai_q',x,y,radius:Q.closeRadius,color:TREE});
  const nearby=new Set(close.map(t=>t.id));
  const life=p.heroState;
  const current=()=>p.alive&&p.heroState===life&&room.getUnit(p.id)===p;
  for(const target of victims.values()){
    if(!current())return;
    if(target.kind==='structure')continue;
    const maxHp=target.kind==='player'?target.stats.maxHp:target.maxHp;
    const bonus=maxHp*Q.targetMaxHpRatio;
    applyDamage(room,p,target,Q.damage[rank]+(target.kind==='minion'?Math.min(Q.minionMaxBonus,bonus):bonus),'magic','skill');
    if(!current())return;
    if(!target.alive)continue;
    if(nearby.has(target.id)&&!(target.kind==='player'&&target.unstoppable)){
      startKnockback(room,target,x,y,Q.knockbackDistance,false,0,p.id,Q.knockbackDistance/Q.knockbackDuration);
      applyCC(room,target,'knockback',Q.knockbackDuration,0,p.id);
    }
    applyCC(room,target,'slow',Q.slowDuration,Q.slowPct,p.id);
  }
}

function twist(room:GameRoomContext,p:PlayerEntity,targetId:string|undefined,rank:number):boolean{
  if(p.rootRemaining>0||p.cooldowns.W>0||p.mp<W.mana)return false;
  const target=enemyTarget(room,p,targetId,W.range,'W');
  if(!target||!beginCast(p,'W',W.mana,W.cd[rank]))return false;
  markPositionDiscontinuity(p);
  const state=p.heroState;
  dashToTarget(room,p,target,W.dashSpeed,t=>{
    if(!p.alive||p.heroState!==state||!t.alive||t.team===p.team)return;
    applyDamage(room,p,t,W.damage[rank],'magic','skill');
    if(t.alive)applyCC(room,t,'root',W.rootDuration[rank],0,p.id);
    room.emitEffect({kind:'hero_area',visual:'maokai_w',x:t.x,y:t.y,radius:t.radius,color:TREE});
  },true,W.behindGap);
  return true;
}

function throwSapling(room:GameRoomContext,p:PlayerEntity,tx:number,ty:number,rank:number):boolean{
  if(!beginCast(p,'E',E.mana,E.cd[rank],E.castSeconds))return false;
  p.facing=direction(p,tx,ty).angle;
  const state=p.heroState;
  const land=(x:number,y:number)=>{
    if(!p.alive||p.heroState!==state||room.getUnit(p.id)!==p)return;
    const bush=BUSHES.some(b=>x>=b.x&&x<=b.x+b.w&&y>=b.y&&y<=b.y+b.h);
    let arming=E.armDelay;
    let id:string;
    id=addZone(room,p,{
      x,y,radius:E.triggerRadius,duration:bush?E.bushDuration:E.duration,
      visual:bush?'maokai_e_bush':'maokai_e_trap',visibility:bush?'bush':undefined,reveal:true,cancelWhenOwnerReset:true,
      onTick:dt=>{
        arming=Math.max(0,arming-dt);
        if(arming>0||!enemiesInRadius(room,p,x,y,E.triggerRadius).length)return;
        if(!removeZoneById(room,p,id))return;
        room.emitEffect({kind:'hero_area',visual:'maokai_e',x,y,radius:E.radius,color:TREE});
        for(const t of enemiesInRadius(room,p,x,y,E.radius)){
          applyDamage(room,p,t,E.damage[rank]*(bush?E.bushDamageMultiplier:1),'magic','skill');
          if(t.alive)applyCC(room,t,'slow',E.slowDuration,E.slowPct,p.id);
        }
      },
    });
  };
  const point=groundPoint(room,p,tx,ty,E.range),distance=Math.hypot(point.x-p.x,point.y-p.y);
  if(distance<=.001)land(point.x,point.y);
  else launchLine(room,p,{tx:point.x,ty:point.y,range:distance,radius:E.missileRadius,speed:E.missileSpeed,visual:'maokai_e_flight',targetTeam:'none',cancelWhenOwnerReset:true,onEnd:land});
  return true;
}

function grasp(room:GameRoomContext,p:PlayerEntity,tx:number,ty:number,rank:number):boolean{
  if(!beginCast(p,'R',R.mana,R.cd[rank],R.castSeconds))return false;
  const aimed=direction(p,tx,ty);
  const alongLane=Math.abs(aimed.dy)<=Math.sin(R.laneSnapAngleDeg*Math.PI/180);
  const sign=aimed.dx>=0?1:-1;
  const d=alongLane?{dx:sign,dy:0,angle:sign>0?0:Math.PI}:aimed;
  p.facing=d.angle;
  const seen=new Set<string>();
  const half=(R.branchCount-1)/2;
  const left=BRIDGE_LEFT+R.branchRadius,right=BRIDGE_RIGHT-R.branchRadius;
  const top=BRIDGE_TOP+R.branchRadius,bottom=BRIDGE_BOTTOM-R.branchRadius;
  const originX=Math.max(left,Math.min(right,p.x));
  const originY=alongLane?LANE_Y:Math.max(top,Math.min(bottom,p.y));
  // Lane-parallel casts always span the whole playable bridge even if the
  // caster hugs one wall. Diagonal casts preserve aim and clip invalid lanes.
  const corridor=alongLane?(BRIDGE_BOTTOM-BRIDGE_TOP)/2:R.corridorRadius;
  const starts:{x:number;y:number}[]=[];
  for(let i=0;i<R.branchCount;i++){
    const offset=half>0?(i-half)*(corridor-R.branchRadius)/half:0;
    const x=originX-d.dy*offset,y=originY+d.dx*offset;
    if(x>=left&&x<=right&&y>=top&&y<=bottom)starts.push({x,y});
  }
  // With an even number of lanes, a diagonal cast at an exact corner can
  // have no legal side lane. The inset origin is always a legal center.
  if(!starts.length)starts.push({x:originX,y:originY});
  for(const {x:startX,y:startY} of starts){
    launchLine(room,p,{
      tx:startX+d.dx*R.range,ty:startY+d.dy*R.range,startX,startY,
      range:R.range,radius:R.branchRadius,speed:R.speed,visual:'maokai_r',blockable:false,championsOnly:true,maxHits:1,
      onHit:(t,traveled)=>{
        if(seen.has(t.id)||room.getUnit(p.id)!==p)return;
        seen.add(t.id);
        applyDamage(room,p,t,R.damage[rank],'magic','skill');
        if(t.alive)applyCC(room,t,'root',R.rootMin+(R.rootMax-R.rootMin)*Math.min(1,traveled/R.range),0,p.id);
      },
    });
  }
  return true;
}

export const maokaiKit:HeroKit={
  onCastInterrupted:interruptMaokaiQ,
  cast(room,p,skill,tx,ty,rank,targetId){
    if(windingUp(p))return false;
    switch(skill){
      case 'Q':return slam(room,p,tx,ty,rank);
      case 'W':return twist(room,p,targetId,rank);
      case 'E':return throwSapling(room,p,tx,ty,rank);
      case 'R':return grasp(room,p,tx,ty,rank);
      default:return false;
    }
  },
  requiresMobility(_p,skill){return skill==='W';},
  // Used by ordinary walking and movement summoners (Flash/Mark recast).
  canMove(p){return !windingUp(p);},
  untargetable(p){return p.dash?.kind==='hero_dash'&&p.dash.untargetable===true;},
  reset(p){p.heroState.sapCooldown=0;delete p.heroState.maokaiQWindup;},
  tick(room,p,dt){
    p.heroState.sapCooldown=Math.max(0,passiveCd(p)-dt);
    if(windingUp(p)&&(p.ccHardRemaining>0||p.silenceRemaining>0||p.charm||p.knockback))interruptMaokaiQ(room,p);
  },
  onNearbyCast(_room,p,caster){
    if(p.alive&&Math.hypot(p.x-caster.x,p.y-caster.y)<=P.castRange){
      p.heroState.sapCooldown=Math.max(0,passiveCd(p)-P.castReduction);
    }
  },
  passive(p){const cd=passiveCd(p);return {cd,maxCd:P.cd,active:p.alive&&cd<=0};},
  onAttack(room,p,target){
    if(passiveCd(p)>0||p.hp>=p.stats.maxHp||target.kind==='structure'||target.team===p.team)return;
    return {onHit:()=>{
      if(!p.alive||passiveCd(p)>0)return;
      p.heroState.sapCooldown=P.cd;
      const before=p.hp;
      p.hp=Math.min(p.stats.maxHp,p.hp+P.baseHeal+p.stats.maxHp*P.maxHpHealPct);
      room.emitEffect({kind:'text',x:p.x,y:p.y-p.radius,text:'+'+Math.round(p.hp-before),color:TREE},{subjectId:p.id});
    }};
  },
};
