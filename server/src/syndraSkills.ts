import config from './config/syndra.json' with {type:'json'};
import type {HeroKit} from './heroKit.js';
import type {GameRoomContext,PlayerEntity,CombatUnit,MinionEntity} from './types.js';
import {applyDamage,applyCC} from './combat.js';
import {clampToBridge} from './physics.js';
import {startKnockback} from './skillDashes.js';
import {captureFollowEpoch,withFollowEpoch} from './skillFollow.js';
import {addZone,removeZoneById,beginCast,direction,groundPoint,enemiesInRadius,enemyTarget,coneTargets,launchLine,launchHoming} from './heroRuntime.js';

const {P:{params:P},Q:{params:Q},W:{params:W},E:{params:E},R:{params:R}}=config.skills;
type Sphere={id:string;x:number;y:number};
type PendingSphere={x:number;y:number;push?:()=>void};
const pendingSets=new WeakMap<PlayerEntity['heroState'],Set<PendingSphere>>();
function pendingSpheres(p:PlayerEntity){let s=pendingSets.get(p.heroState);if(!s){s=new Set();pendingSets.set(p.heroState,s);}return s;}
const sets=new WeakMap<PlayerEntity['heroState'],Sphere[]>();
function spheres(p:PlayerEntity){let s=sets.get(p.heroState);if(!s){s=[];sets.set(p.heroState,s);}return s;}
function stacks(p:PlayerEntity){return p.heroMatchState.syndraStacks??0;}
function remove(room:GameRoomContext,p:PlayerEntity,s:Sphere){
  const list=spheres(p),index=list.indexOf(s);
  if(index>=0)list.splice(index,1);
  removeZoneById(room,p,s.id);
}
function createSphere(room:GameRoomContext,p:PlayerEntity,x:number,y:number){
  if(!p.alive)return;
  const list=spheres(p);
  while(list.length>=Q.maxSpheres)remove(room,p,list[0]);
  const duration=Q.sphereDuration+(stacks(p)>=P.upgradeStacks?P.extraSphereDuration:0);
  const sphere:Sphere={id:'',x,y};
  sphere.id=addZone(room,p,{x,y,radius:Q.sphereRadius,duration,visual:'syndra_sphere',cancelWhenOwnerReset:true,onEnd(){
    const i=list.indexOf(sphere);if(i>=0)list.splice(i,1);
  }});
  list.push(sphere);
}
function gain(p:PlayerEntity,t:CombatUnit){
  if(t.kind==='player')p.heroMatchState.syndraStacks=Math.min(P.maxStacks,stacks(p)+P.championHit);
}
function damage(room:GameRoomContext,p:PlayerEntity,t:CombatUnit,amount:number){
  gain(p,t);applyDamage(room,p,t,amount,'magic','skill');
}
const alive=(p:PlayerEntity,state:PlayerEntity['heroState'])=>p.alive&&p.heroState===state;
function delayed(room:GameRoomContext,p:PlayerEntity,pos:{x:number;y:number},radius:number,delay:number,visual:string,fn:()=>void){
  addZone(room,p,{...pos,radius,duration:delay,visual,cancelWhenOwnerReset:true,onEnd:fn});
}

function artCast(room:GameRoomContext,p:PlayerEntity,skill:number,tx:number,ty:number){
  p.heroState.syndraArtCode=skill;p.heroState.syndraArtUntil=room.time+.26;p.heroState.syndraArtFacing=direction(p,tx,ty).angle;
}
function castQ(room:GameRoomContext,p:PlayerEntity,tx:number,ty:number,r:number){
  if(!beginCast(p,'Q',Q.mana[r],Q.cd[r]))return false;
  artCast(room,p,1,tx,ty);
  const pos=groundPoint(room,p,tx,ty,Q.range);
  // The sphere is not yet collectible/visible as a completed Q, but an E
  // cast during windup may reserve it if the actual cone intersects it.
  const waiting=pendingSpheres(p),pending:PendingSphere={...pos};waiting.add(pending);
  delayed(room,p,pos,Q.radius,Q.delay,'syndra_q_warning',()=>{
    waiting.delete(pending);
    for(const t of enemiesInRadius(room,p,pos.x,pos.y,Q.radius))damage(room,p,t,Q.damage[r]);
    room.emitEffect({kind:'hero_area',visual:'syndra_q',...pos,radius:Q.radius,color:'#9c67ff'});
    if(pending.push)pending.push();else createSphere(room,p,pos.x,pos.y);
  });return true;
}

type Payload={kind:'sphere'}|{kind:'minion';unit:MinionEntity};
type Carry={payload:Payload;flightZone?:string};
const carries=new WeakMap<PlayerEntity['heroState'],Carry>();
function restoreMinion(room:GameRoomContext,unit:MinionEntity,pos:{x:number;y:number}){
  // Pickup does not kill the unit. Restore the identical object and ID exactly once.
  Object.assign(unit,clampToBridge(room,pos.x,pos.y,unit.radius));
  unit.z=0;unit.alive=true;unit.knockback=null;
  room.minions.set(unit.id,unit);
}
function takePayload(room:GameRoomContext,p:PlayerEntity,tx:number,ty:number,id?:string):Payload|undefined{
  const candidates:{distance:number;payload:Payload;sphere?:Sphere}[]=[];
  for(const s of spheres(p)){
    const distance=Math.hypot(s.x-tx,s.y-ty);
    if(Math.hypot(s.x-p.x,s.y-p.y)<=W.pickRange&&distance<=W.pickTolerance)
      candidates.push({distance,payload:{kind:'sphere'},sphere:s});
  }
  const eligible=(unit:MinionEntity)=>unit.alive&&unit.team!==p.team&&!unit.summon&&Math.hypot(unit.x-p.x,unit.y-p.y)<=W.pickRange+unit.radius;
  for(const unit of room.minions.values()){
    if(!eligible(unit))continue;
    const d=Math.hypot(unit.x-tx,unit.y-ty);
    if(unit.id===id||d<=W.pickTolerance+unit.radius)candidates.push({distance:unit.id===id?-1:d,payload:{kind:'minion',unit}});
  }
  const choice=candidates.sort((a,b)=>a.distance-b.distance)[0];
  if(!choice)return undefined;
  // This function is called only after affordability/cooldown validation.
  if(choice.sphere)remove(room,p,choice.sphere);
  else if(choice.payload.kind==='minion'){
    const unit=choice.payload.unit;
    room.minions.delete(unit.id);
    // Outstanding direct references cannot damage or displace the carried unit.
    // No death handler is run; HP and all reward counters remain intact.
    unit.alive=false;unit.knockback=null;unit.attackTimer=0;
    room.projectiles=room.projectiles.filter(pr=>pr.targetId!==unit.id&&pr.ownerId!==unit.id);
  }
  return choice.payload;
}
function dropCarry(room:GameRoomContext,p:PlayerEntity,restoreSphere:boolean){
  const carry=carries.get(p.heroState);if(!carry)return;
  carries.delete(p.heroState);p.heroState.syndraHold=0;
  if(carry.flightZone)removeZoneById(room,p,carry.flightZone);
  const payload=carry.payload;
  if(payload.kind==='minion')restoreMinion(room,payload.unit,p);
  else if(restoreSphere)createSphere(room,p,p.x,p.y);
}
function castW(room:GameRoomContext,p:PlayerEntity,tx:number,ty:number,r:number,id?:string){
  const carry=carries.get(p.heroState);
  if(carry){
    if(carry.flightZone||(p.heroState.syndraHold??0)<=0)return false;
    p.heroState.syndraHold=0;
    artCast(room,p,2,tx,ty);
    const payload=carry.payload;
    const pos=groundPoint(room,p,tx,ty,W.range);
    const payloadRadius=payload.kind==='minion'?payload.unit.radius:Q.sphereRadius;
    // Spell impact must match the aimed center; only the released minion is physically clamped.
    const distance=Math.hypot(pos.x-p.x,pos.y-p.y);
    if(distance>0)launchLine(room,p,{tx:pos.x,ty:pos.y,range:distance,speed:distance/W.delay,radius:payloadRadius,
      visual:payload.kind==='sphere'?'syndra_w_sphere_throw':`syndra_w_minion_${payload.unit.minionType}_throw`,
      targetTeam:'none',cancelWhenOwnerReset:true});
    const state=p.heroState;
    carry.flightZone=addZone(room,p,{...pos,radius:W.radius,duration:W.delay,
      visual:payload.kind==='sphere'?'syndra_w_warning':'syndra_w_minion_warning',cancelWhenOwnerReset:true,onEnd(){
        if(!alive(p,state)||carries.get(state)!==carry)return;
        carries.delete(state);
        if(payload.kind==='minion')restoreMinion(room,payload.unit,pos);
        for(const t of enemiesInRadius(room,p,pos.x,pos.y,W.radius)){
          damage(room,p,t,W.damage[r]);applyCC(room,t,'slow',W.slowDuration,W.slowPct[r],p.id);
        }
        room.emitEffect({kind:'hero_area',visual:'syndra_w',...pos,radius:W.radius,color:'#8849e8'});
        if(payload.kind==='sphere')createSphere(room,p,pos.x,pos.y);
      }});
    return true;
  }
  if(!p.alive||p.cooldowns.W>0||p.mp<W.mana[r])return false;
  const payload=takePayload(room,p,tx,ty,id);
  if(!payload)return false;
  beginCast(p,'W',W.mana[r],W.cd[r]);
  artCast(room,p,2,tx,ty);
  carries.set(p.heroState,{payload});p.heroState.syndraHold=W.holdDuration;
  return true;
}

function castE(room:GameRoomContext,p:PlayerEntity,tx:number,ty:number,r:number){
  if(!beginCast(p,'E',E.mana,E.cd[r]))return false;
  artCast(room,p,3,tx,ty);
  const aim=direction(p,tx,ty),half=E.coneHalfAngleDeg*Math.PI/180,hit=new Set<string>(),stunned=new Set<string>();
  const state=p.heroState;
  function hitOnce(t:CombatUnit){if(!hit.has(t.id)){hit.add(t.id);damage(room,p,t,E.damage[r]);}}
  room.emitEffect({kind:'hero_cone',visual:'syndra_e',x:p.x,y:p.y,radius:E.range,angle:aim.angle,halfAngle:half,color:'#b68aff'});
  for(const t of coneTargets(room,p,tx,ty,E.range,half)){
    hitOnce(t);
    if(applyCC(room,t,'knockback',E.knockDistance/E.knockSpeed,0,p.id))
      startKnockback(room,t,p.x,p.y,E.knockDistance,false,0,p.id,E.knockSpeed);
  }
  // Freeze E's origin/direction and follow context at this cast. A later
  // materialized Q never re-aims when the caster walks or turns.
  const origin={x:p.x,y:p.y},epoch=captureFollowEpoch(p);
  function pushDirection(s:{x:number;y:number}){
    const dist=Math.hypot(s.x-origin.x,s.y-origin.y),d=dist<=.001?aim:direction(origin,s.x,s.y);
    if(dist>E.range+Q.sphereRadius)return;
    const offset=Math.acos(Math.max(-1,Math.min(1,d.dx*aim.dx+d.dy*aim.dy)));
    if(dist>Q.sphereRadius&&offset>half+Math.asin(Math.min(1,Q.sphereRadius/dist)))return;
    return d;
  }
  function launch(s:{x:number;y:number},d:{dx:number;dy:number}){
    if(!alive(p,state))return;
    withFollowEpoch(p,epoch,()=>launchLine(room,p,{startX:s.x,startY:s.y,tx:s.x+d.dx*E.sphereRange,ty:s.y+d.dy*E.sphereRange,
      range:E.sphereRange,speed:E.sphereSpeed,radius:E.sphereLineRadius,visual:'syndra_e_sphere',cancelWhenOwnerReset:true,
      onHit(t){if(!alive(p,state))return;hitOnce(t);if(!stunned.has(t.id)){stunned.add(t.id);applyCC(room,t,'stun',E.stunDuration,0,p.id);}},
      onEnd(x,y){if(alive(p,state))createSphere(room,p,x,y);}
    }));
  }
  for(const s of [...spheres(p)]){
    const d=pushDirection(s);if(!d)continue;
    remove(room,p,s);launch(s,d);
  }
  for(const s of pendingSpheres(p)){
    if(s.push)continue;const d=pushDirection(s);
    if(d)s.push=()=>launch(s,d);
  }
  return true;
}
function castR(room:GameRoomContext,p:PlayerEntity,r:number,id?:string){
  if(p.cooldowns.R>0||p.mp<R.mana||!id||room.getUnit(id)?.kind!=='player')return false;
  const target=enemyTarget(room,p,id,R.range,'R');
  if(!target||!beginCast(p,'R',R.mana,R.cd[r]))return false;
  artCast(room,p,4,target.x,target.y);
  const available=spheres(p).filter(s=>Math.hypot(s.x-p.x,s.y-p.y)<=R.sphereCollectRange).slice(0,R.maxExtraSpheres);
  for(const s of available)remove(room,p,s);
  const count=R.baseSpheres+available.length+(stacks(p)>=P.bonusVolleyStacks?P.extraVolley:0);
  const state=p.heroState;
  let awarded=false;
  const fire=()=>{
    if(!alive(p,state)||!target.alive)return;
    launchHoming(room,p,target,{speed:R.missileSpeed,radius:R.missileRadius,visual:'syndra_r',damage:R.damagePerSphere[r],dmgType:'magic',onHit(t){
      if(!awarded){awarded=true;gain(p,t);}
    }});
  };
  fire();
  for(let i=1;i<count;i++)delayed(room,p,{x:target.x,y:target.y},R.missileRadius,i*R.volleyInterval,'syndra_r_charge',fire);
  return true;
}
export const syndraKit:HeroKit={
  passive(p){const n=stacks(p);return {cd:0,maxCd:0,active:n>=P.upgradeStacks,stacks:n,maxStacks:P.maxStacks};},
  tick(room,p,dt){const hold=p.heroState.syndraHold??0;if(hold>0){p.heroState.syndraHold=Math.max(0,hold-dt);if(hold<=dt)dropCarry(room,p,true);}},
  onLeaveCombat(room,p){dropCarry(room,p,false);},
  skillState(p,skill){if(skill==='W'){const hold=p.heroState.syndraHold??0;
    const payload=carries.get(p.heroState)?.payload;
    return hold>0&&payload?{heldKind:payload.kind,heldMinionKind:payload.kind==='minion'?payload.unit.minionType:undefined,cd:0,active:true,activeTimer:hold,activeDuration:W.holdDuration,manaCost:0,geometry:{kind:'ground',range:W.range,radius:W.radius}}:
      {geometry:{kind:'ground',range:W.pickRange,radius:W.pickTolerance}};}return {};},
  cast(room,p,skill,tx,ty,r,id){
    switch(skill){case 'Q':return castQ(room,p,tx,ty,r);case 'W':return castW(room,p,tx,ty,r,id);case 'E':return castE(room,p,tx,ty,r);case 'R':return castR(room,p,r,id);}
  }
};
