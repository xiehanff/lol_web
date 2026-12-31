import config from './config/talon.json' with {type:'json'};
import {setInstantArtCast} from './instantArtCast.js';
import {applyCC,applyDamage,applyAttackBonusDamage,resetBasicAttack,startBasicAttackWindup,holdBasicAttackRecovery,basicAttackReady,computeStats,getStructureInvulnerable} from './combat.js';
import {beginCast,direction,enemyTarget,launchLine,addZone,removeZoneById,type LineVisualEnd} from './heroRuntime.js';
import {cancelFollow,captureFollowEpoch,withFollowEpoch,noteSkillHit} from './skillFollow.js';
import {markPositionDiscontinuity} from './positionDiscontinuity.js';
import {checkTerrainCollision,sweepTerrain} from './physics.js';
import {PROJECTILE_HEIGHT} from './projectilePlane.js';
import {isUntargetable} from './heroKits.js';
import type {HeroKit} from './heroKit.js';
import type {CombatUnit,GameRoomContext,PlayerEntity} from './types.js';

const {P:{params:P},Q:{params:Q},W:{params:W},E:{params:E},R:{params:R}}=config.skills;
const STEEL='#d8e7f0',BLOOD='#a21b30';
const value=(p:PlayerEntity,key:string)=>p.heroState[key]??0;
type Blade={x:number;y:number;source:LineVisualEnd;zone?:string};
type Ring={life:PlayerEntity['heroState'];epoch:number|null;returnEpoch:number|null;rank:number;damage:number;out:Set<string>;back:Set<string>;blades:Blade[];recalled:boolean};
type CutMark={target:CombatUnit;targetLife?:PlayerEntity['heroState'];until:number;ratio:number};
const rings=new WeakMap<PlayerEntity,Ring>(),marks=new WeakMap<PlayerEntity,CutMark>();
const living=(room:GameRoomContext,p:PlayerEntity,life:PlayerEntity['heroState'])=>p.alive&&p.heroState===life&&room.getUnit(p.id)===p;
const controlled=(t:CombatUnit)=>t.kind!=='structure'&&(
  t.slowRemaining>0&&t.slowPct>0||t.rootRemaining>0||t.ccHardRemaining>0||!!t.charm||!!t.knockback||t.kind==='player'&&t.silenceRemaining>0);
function blood(room:GameRoomContext,t:CombatUnit,weak=false){
  room.emitEffect({kind:'hero_area',visual:'talon_blood',x:t.x,y:t.y,radius:t.radius*(weak?0.55:1),color:BLOOD},t.kind==='player'?{subjectId:t.id}:undefined);
}
function hitOnce(room:GameRoomContext,p:PlayerEntity,t:CombatUnit,hit:Set<string>,damage:number,slow=false){
  if(hit.has(t.id)||!t.alive)return;
  hit.add(t.id);
  applyDamage(room,p,t,damage,'physical','skill',false,health=>{if(health>0)blood(room,t);});
  if(slow&&t.alive)applyCC(room,t,'slow',W.slowDuration,W.slowPct,p.id);
}

function bleed(room:GameRoomContext,p:PlayerEntity,t:PlayerEntity,rank:number,bonusAd:number){
  const life=t.heroState;
  const damage=(Q.bleedDamage[rank]+bonusAd*Q.bleedBonusAdRatio)/(Q.bleedDuration/Q.bleedInterval);
  let elapsed=0,done=0;
  // A committed AA's bleed is not a new follow order, and won't migrate
  // to a respawned target with the same player ID.
  withFollowEpoch(p,null,()=>addZone(room,p,{x:t.x,y:t.y,radius:0,duration:Q.bleedDuration,
    visual:'talon_q_bleed',visibility:'internal',
    onTick(dt){
      if(!t.alive||t.heroState!==life||room.getUnit(t.id)!==t)return;
      elapsed+=dt;
      while(done<Q.bleedDuration/Q.bleedInterval&&elapsed+1e-8>=(done+1)*Q.bleedInterval&&t.alive){
        done++;applyDamage(room,p,t,damage,'physical','skill',false,health=>{if(health>0)blood(room,t,true);});
      }
    }
  }));
}

function rake(room:GameRoomContext,p:PlayerEntity,tx:number,ty:number,rank:number):boolean{
  if(!beginCast(p,'W',W.mana[rank],W.cd[rank],W.castSeconds))return false;
  const aim=direction(p,tx,ty),half=W.coneHalfAngleDeg*Math.PI/180;
  const life=p.heroState,out=new Set<string>(),back=new Set<string>();
  const outDamage=W.outDamage[rank]+p.stats.bonusAd*W.outBonusAdRatio;
  const returnDamage=W.returnDamage[rank]+p.stats.bonusAd*W.returnBonusAdRatio;
  p.facing=aim.angle;
  setInstantArtCast(room,p,'W',{x:tx,y:ty});
  for(let i=0;i<W.bladeCount;i++){
    const angle=aim.angle-half+2*half*i/(W.bladeCount-1);
    launchLine(room,p,{tx:p.x+Math.cos(angle)*W.range,ty:p.y+Math.sin(angle)*W.range,
      range:W.range,radius:W.corridorRadius,speed:W.speed,visual:'talon_w_out',aimDistance:Math.hypot(tx-p.x,ty-p.y),cancelWhenOwnerReset:true,
      onHit:t=>hitOnce(room,p,t,out,outDamage,true),
      onEnd:(x,y,source)=>{
        if(!living(room,p,life))return;
        launchLine(room,p,{startX:x,startY:y,tx:p.x,ty:p.y,range:W.returnMaxTravel,radius:W.corridorRadius,
          speed:W.returnSpeed,visual:'talon_w_return',homeToCaster:true,returnFrom:source,previousProjectileId:source.projectileId,cancelWhenOwnerReset:true,
          onHit:t=>hitOnce(room,p,t,back,returnDamage,true)});
      }});
  }
  return true;
}

/** Backside landing is a blink, never a path through terrain. Search only
 * the target's rear semicircle; keep exact body clearance and don't pay
 * if walls or live structures make all rear landing candidates impossible. */
function landing(room:GameRoomContext,p:PlayerEntity,t:CombatUnit){
  const aim=direction(p,t.x,t.y),gap=p.radius+t.radius+E.backGap;
  for(const off of [0,Math.PI/12,-Math.PI/12,Math.PI/6,-Math.PI/6,Math.PI/4,-Math.PI/4,Math.PI/3,-Math.PI/3,Math.PI/2,-Math.PI/2]){
    const a=aim.angle+off,x=t.x+Math.cos(a)*gap,y=t.y+Math.sin(a)*gap;
    const d=Math.hypot(x-p.x,y-p.y);
    if(checkTerrainCollision(room,x,y,p.radius))continue;
    if(d>.001&&sweepTerrain(room,p.x,p.y,(x-p.x)/d,(y-p.y)/d,d,p.radius)<d-.03)continue;
    return{x,y};
  }
  return undefined;
}
function cutthroat(room:GameRoomContext,p:PlayerEntity,rank:number,targetId?:string):boolean{
  if(p.rootRemaining>0||p.knockback||p.cooldowns.E>0||p.mp<E.mana[rank])return false;
  const t=enemyTarget(room,p,targetId,E.range,'E');
  if(!t||(t.kind==='player'&&isUntargetable(t)))return false;
  const pos=landing(room,p,t);
  if(!pos||!beginCast(p,'E',E.mana[rank],E.cd[rank],E.castSeconds))return false;
  const x=p.x,y=p.y;
  markPositionDiscontinuity(p);p.x=pos.x;p.y=pos.y;
  p.facing=direction(p,t.x,t.y).angle;
  p.moveTarget=null;p.attackMoveTarget=null;p.pendingCast=null;p.attackTargetId=t.id;p.resumeAttackOnlyInRange=false;
  resetBasicAttack(p);
  setInstantArtCast(room,p,'E',t);
  marks.set(p,{target:t,targetLife:t.kind==='player'?t.heroState:undefined,until:room.time+E.ampDuration,ratio:E.damageAmpPct[rank]});
  if(t.kind==='player'){applyCC(room,t,'silence',E.silenceDuration,0,p.id);noteSkillHit(room,p,t,true);}
  room.emitEffect({kind:'hero_line',visual:'talon_e',x,y,x2:p.x,y2:p.y,radius:p.radius,color:STEEL});
  return true;
}

function sendReturn(room:GameRoomContext,p:PlayerEntity,r:Ring,blade:Blade){
  if(blade.zone)removeZoneById(room,p,blade.zone);
  if(!living(room,p,r.life))return;
  withFollowEpoch(p,r.returnEpoch,()=>launchLine(room,p,{startX:blade.x,startY:blade.y,tx:p.x,ty:p.y,range:R.returnMaxTravel,
    radius:R.corridorRadius,speed:R.returnSpeed,visual:'talon_r_return',homeToCaster:true,returnFrom:blade.source,parkedBladeId:blade.zone,previousProjectileId:blade.source.projectileId,cancelWhenOwnerReset:true,
    onHit:t=>hitOnce(room,p,t,r.back,r.damage)}));
}
function recall(room:GameRoomContext,p:PlayerEntity,manual=false){
  const r=rings.get(p);
  if(!r||r.recalled)return false;
  r.recalled=true;r.returnEpoch=manual?captureFollowEpoch(p):r.epoch;
  p.heroState.talonR=0;p.heroState.talonRAttackOrdered=0;p.invisibleRemaining=0;
  computeStats(p,room);
  for(const blade of r.blades)sendReturn(room,p,r,blade);
  r.blades.length=0;
  room.emitEffect({kind:'hero_area',visual:'talon_r',x:p.x,y:p.y,radius:p.radius,color:STEEL});
  return true;
}
// Called only after an offensively used summoner spell passes all ordinary
// validation. The player's new command supersedes old ring follow callbacks.
export function talonStealthActive(p:PlayerEntity):boolean{return p.championId==='talon'&&p.alive&&value(p,'talonR')>0;}
export function recallTalonForSummoner(room:GameRoomContext,p:PlayerEntity):void{
  if(!talonStealthActive(p))return;
  cancelFollow(p);recall(room,p);
}
function shadowAssault(room:GameRoomContext,p:PlayerEntity,rank:number):boolean{
  if(value(p,'talonR')>0){
    if(R.duration-value(p,'talonR')<R.recastDelay-1e-8)return false;
    return recall(room,p,true);
  }
  if(!beginCast(p,'R',R.mana[rank],R.cd[rank],R.castSeconds))return false;
  // Existing autonomous chase must not instantly consume the new stealth.
  if(p.attackTargetId||p.attackMoveTarget||p.pendingCast){p.moveTarget=null;}
  p.attackTargetId=null;p.attackMoveTarget=null;p.pendingCast=null;p.aaWindup=0;p.aaWindupTargetId=null;p.aaEmpoweredSnapshot=false;
  p.heroState.talonRAttackOrdered=0;p.heroState.talonR=R.duration;p.invisibleRemaining=R.duration;
  setInstantArtCast(room,p,'R');
  const r:Ring={life:p.heroState,epoch:captureFollowEpoch(p),returnEpoch:null,rank,damage:R.damage[rank]+p.stats.bonusAd*R.bonusAdRatio,
    out:new Set(),back:new Set(),blades:[],recalled:false};
  rings.set(p,r);
  room.emitEffect({kind:'hero_area',visual:'talon_r',x:p.x,y:p.y,radius:R.range,color:STEEL});
  for(let i=0;i<R.bladeCount;i++){
    const angle=p.facing+2*Math.PI*i/R.bladeCount;
    launchLine(room,p,{tx:p.x+Math.cos(angle)*R.range,ty:p.y+Math.sin(angle)*R.range,
      range:R.range,radius:R.corridorRadius,speed:R.speed,visual:'talon_r_out',cancelWhenOwnerReset:true,
      stopTravel:()=>r.recalled,
      onHit:t=>hitOnce(room,p,t,r.out,r.damage),
      onEnd:(x,y,source)=>{
        if(!living(room,p,r.life))return;
        const blade:Blade={x,y,source};
        if(r.recalled){sendReturn(room,p,r,blade);return;}
        blade.zone=addZone(room,p,{x,y,radius:R.corridorRadius,duration:R.duration,visual:'talon_r_blade',angle:source.launch.facing,visualHeight:PROJECTILE_HEIGHT,cancelWhenOwnerReset:true});
        r.blades.push(blade);
      }});
  }
  computeStats(p,room);
  return true;
}

function canStrikeQ(room:GameRoomContext,p:PlayerEntity,t:CombatUnit|null):t is CombatUnit{
  return !!t?.alive&&t.team!==p.team&&
    (t.kind!=='player'||(!isUntargetable(t)&&room.isEnemyVisibleToTeam(t,p.team)))&&
    (t.kind!=='structure'||!getStructureInvulnerable(room,t))&&
    Math.hypot(t.x-p.x,t.y-p.y)<=p.stats.range+t.radius;
}
/** Q is its own damage event, independent of the ordinary AA it resets. */
function strikeQ(room:GameRoomContext,p:PlayerEntity,t:CombatUnit):void{
  if(value(p,'talonQ')<=0||!canStrikeQ(room,p,t)||!p.alive)return;
  const rank=value(p,'talonQRank'),bonusAd=p.stats.bonusAd;
  p.heroState.talonQ=0;p.heroState.talonQBufferedAA=0;
  p.heroState.talonPreQNormalTick=p.heroState.talonNormalHitTick??-1;
  p.heroState.talonQHitTick=room.tick;p.heroState.talonQRecoveryUntilTick=holdBasicAttackRecovery(p,room.tick,Q.recoverySeconds);p.anim='attack';p.animTimer=Math.max(p.animTimer,config.basicAttack.animationSeconds);
  if(t.kind==='structure')return; // Q bonus damage never applies to towers.
  const hp=t.hp,angle=direction(p,t.x,t.y).angle;p.facing=angle;
  const dealt=applyAttackBonusDamage(room,p,t,Q.damage[rank]+bonusAd*Q.bonusAdRatio,'physical');
  if(t.hp<hp)blood(room,t);
  room.emitEffect({kind:'hero_area',visual:'talon_q',x:t.x,y:t.y,x2:p.x,y2:p.y,angle,radius:t.radius,color:STEEL},
    t.kind==='player'?{subjectId:t.id}:undefined);
  if(t.kind==='player'&&t.alive&&dealt>0)bleed(room,p,t,rank,bonusAd);
}

export const talonKit:HeroKit={
  reset(p){rings.delete(p);marks.delete(p);p.heroState={};p.heroMarks.clear();p.heroTarget=undefined;},
  tick(room,p,dt){
    p.heroState.talonQ=Math.max(0,value(p,'talonQ')-dt);
    if(p.aaWindup<=0||!p.aaWindupTargetId)p.heroState.talonQBufferedAA=0;
    if(value(p,'talonR')>0){
      p.heroState.talonR=Math.max(0,value(p,'talonR')-dt);
      if(value(p,'talonR')<=1e-9)recall(room,p);
    }
    const mark=marks.get(p);
    if(mark&&(!mark.target.alive||room.time>=mark.until||room.getUnit(mark.target.id)!==mark.target||
        mark.target.kind==='player'&&mark.target.heroState!==mark.targetLife))marks.delete(p);
  },
  passive(){return {cd:0,maxCd:0,active:true};},
  canAttack(p){return value(p,'talonR')<=0||value(p,'talonRAttackOrdered')>0;},
  onOrder(p,order){if(value(p,'talonR')>0)p.heroState.talonRAttackOrdered=order==='attack'||order==='attack_move'?1:0;},
  requiresMobility(_p,skill){return skill==='E';},
  modifyStats(p,stats){if(value(p,'talonR')>0)stats.ms*=1+R.moveSpeedPct;},
  modifyOutgoingDamage(room,p,t,amount,sourceTag,dmgType){
    const mark=marks.get(p);
    return p.alive&&mark?.target===t&&room.time<mark.until&&t.alive&&room.getUnit(t.id)===t&&
      (t.kind!=='player'||t.heroState===mark.targetLife)&&(sourceTag==='skill'||sourceTag==='aa')&&dmgType!=='true'
      ?amount*(1+mark.ratio):amount;
  },
  prepareAttack(room,p,t){
    if(value(p,'talonQ')<=0||!canStrikeQ(room,p,t))return false;
    strikeQ(room,p,t);return true;
  },
  onAttack(room,p,t){
    // Valid offensive AA ends stealth and recalls the ring. The order itself
    // already has priority over delayed blades through the follow epoch.
    recall(room,p);
    const buffered=value(p,'talonQBufferedAA')>0;
    // An empty Q waits for an actual legal attack; an already committed AA
    // completes before the buffered Q, which is followed immediately by AA.
    p.aaEmpoweredSnapshot=false;if(t.alive)p.heroState.talonNormalHitTick=room.tick;
    const damage=p.stats.ad*(controlled(t)?1+P.bonusAttackPct:1);
    return {damage,onHit(){
      if(!buffered)return;
      p.heroState.talonQBufferedAA=0;
      const target=p.attackTargetId?room.getUnit(p.attackTargetId):null;
      if(target&&canStrikeQ(room,p,target))strikeQ(room,p,target);
    }};
  },
  cast(room,p,skill,tx,ty,rank,targetId){
    if(skill==='R')return shadowAssault(room,p,rank);
    let ok=false;
    if(skill==='Q'){
      // A real ready cooldown can refresh an unspent empowerment (including
      // training no-cooldown). It never grants more than one enhanced strike.
      if(!beginCast(p,'Q',Q.mana[rank],Q.cd[rank]))return false;
      // An explicit attack can arrive in the same input batch as Q, before
      // the room's movement/attack tick starts its windup. Preserve that due
      // ordinary attack as well as all stages of an already started swing.
      const prior=p.attackTargetId?room.getUnit(p.attackTargetId):null;
      if(value(p,'talonQ')<=0&&basicAttackReady(p,room.tick)&&p.aaWindup<=0&&
        prior?.alive&&prior.team!==p.team&&(!targetId||targetId===prior.id)&&
        (prior.kind!=='player'||(!isUntargetable(prior)&&room.isEnemyVisibleToTeam(prior,p.team)))&&
        (prior.kind!=='structure'||!getStructureInvulnerable(room,prior))&&
        Math.hypot(prior.x-p.x,prior.y-p.y)<=p.stats.range+prior.radius){
        p.facing=direction(p,prior.x,prior.y).angle;
        startBasicAttackWindup(p,prior.id);
      }
      const committed=p.aaWindup>0&&!!p.aaWindupTargetId&&p.attackTargetId===p.aaWindupTargetId&&!p.aaEmpoweredSnapshot;
      p.heroState.talonQ=Q.duration;p.heroState.talonQRank=rank;p.heroState.talonQBufferedAA=committed?1:0;
      resetBasicAttack(p,committed);
      // Q remains an instant melee empowerment, not a dash or an auto-chase.
      // A valid enemy explicitly hovered by the player means: attack that
      // nearby target now, even after a kiting move/stop cleared the old AA.
      const target=targetId?room.getUnit(targetId):null;
      if(target?.alive&&target.team!==p.team&&
        (target.kind!=='player'||(!isUntargetable(target)&&room.isEnemyVisibleToTeam(target,p.team)))&&
        (target.kind!=='structure'||!getStructureInvulnerable(room,target))&&
        Math.hypot(target.x-p.x,target.y-p.y)<=p.stats.range+target.radius){
        if(p.attackTargetId!==target.id)p.resumeAttackOnlyInRange=true;
        p.attackTargetId=target.id;p.moveTarget=null;p.attackMoveTarget=null;p.pendingCast=null;
      }else if(!p.attackTargetId){
        // An empty/invalid Q only arms the next AA and preserves existing
        // movement/attack-move. Old recent-attack history must not chase a
        // distant enemy when no new legal target was selected.
        cancelFollow(p);
      }
      room.emitEffect({kind:'hero_area',visual:'talon_q_ready',x:p.x,y:p.y,radius:p.radius,color:STEEL},{subjectId:p.id});
      if(!committed){
        const chosen=p.attackTargetId?room.getUnit(p.attackTargetId):null;
        if(canStrikeQ(room,p,chosen))strikeQ(room,p,chosen);
      }
      ok=true;
    }else if(skill==='W')ok=rake(room,p,tx,ty,rank);
    else if(skill==='E')ok=cutthroat(room,p,rank,targetId);
    if(ok)recall(room,p);
    return ok;
  },
  skillState(p,skill){
    const remaining=skill==='Q'?value(p,'talonQ'):skill==='R'?value(p,'talonR'):0;
    if(remaining<=0)return {};
    if(skill==='Q')return {active:true,activeTimer:remaining,activeDuration:Q.duration};
    if(skill==='R')return {active:true,activeTimer:remaining,activeDuration:R.duration,cd:Math.max(0,R.recastDelay-(R.duration-remaining)),waitingConsume:true,manaCost:0};
    return {};
  }
};
