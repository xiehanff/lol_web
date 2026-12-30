import type {CombatUnit,GameRoomContext,PlayerEntity} from './types.js';
import type {SkillKey} from './protocol.js';
import {RECENT_ATTACK_WINDOW_SECONDS} from './champions.js';
import {heroKitFor,isUntargetable} from './heroKits.js';
import {getStructureInvulnerable} from './combatStats.js';

type FollowState={epoch:number;active:boolean;recent?:{id:string;time:number};pending?:string;locked?:string;preferred?:string;targeted?:boolean};
const state=new WeakMap<PlayerEntity,FollowState>();
const contexts=new WeakMap<PlayerEntity,number|null>();
const skillEpochs=new WeakMap<PlayerEntity,Partial<Record<SkillKey,number>>>();
let nextEpoch=0;

function get(p:PlayerEntity):FollowState{let s=state.get(p);if(!s){s={epoch:0,active:false};state.set(p,s);}return s;}
export function cancelFollow(p:PlayerEntity):void{const s=get(p);s.epoch=++nextEpoch;s.active=false;s.pending=undefined;s.locked=undefined;s.preferred=undefined;s.targeted=undefined;s.recent=undefined;}
export function resetFollow(p:PlayerEntity):void{cancelFollow(p);skillEpochs.delete(p);}
export function recentAttackTargetId(room:GameRoomContext,p:PlayerEntity):string|undefined{const r=get(p).recent;return r&&room.time-r.time<=RECENT_ATTACK_WINDOW_SECONDS?r.id:undefined;}
export function recordPrimaryAttack(room:GameRoomContext,p:PlayerEntity,target:CombatUnit):void{
  if(p.alive&&target.alive&&target.team!==p.team)get(p).recent={id:target.id,time:room.time};
}
function valid(room:GameRoomContext,p:PlayerEntity,target:CombatUnit|null):target is CombatUnit{
  return !!target?.alive&&target.team!==p.team&&(target.kind!=='player'||(!isUntargetable(target)&&room.isEnemyVisibleToTeam(target,p.team)))&&(target.kind!=='structure'||!getStructureInvulnerable(room,target));
}
export function isFollowEpochCurrent(p:PlayerEntity,epoch:number|null):boolean{const s=get(p);return epoch!==null&&s.active&&s.epoch===epoch;}
export function captureFollowEpoch(p:PlayerEntity):number|null{
  if(contexts.has(p))return contexts.get(p)??null;
  const s=get(p);return s.active?s.epoch:null;
}
export function withFollowEpoch<T>(p:PlayerEntity,epoch:number|null,fn:()=>T):T{
  const had=contexts.has(p),before=contexts.get(p);contexts.set(p,epoch);
  try{return fn();}finally{if(had)contexts.set(p,before??null);else contexts.delete(p);}
}
// Tick-driven abilities must keep the epoch of the original cast rather
// than accidentally borrowing a later cast's permission to follow.
export function withSkillFollow<T>(p:PlayerEntity,skill:SkillKey,fn:()=>T):T{
  return withFollowEpoch(p,skillEpochs.get(p)?.[skill]??null,fn);
}
export function executeWithFollow(room:GameRoomContext,p:PlayerEntity,fn:()=>boolean,skill?:SkillKey,preferred?:string,targeted=false):boolean{
  const s=get(p),previous={...s},oldPendingCast=p.pendingCast,oldDash=p.dash;
  const token=++nextEpoch,start=room.projectiles.length;
  Object.assign(s,{epoch:token,active:true,pending:undefined,locked:undefined,preferred,targeted});
  const result=withFollowEpoch(p,token,fn);
  if(!result){
    // A valid cast queued to walk into range is already a newer command.
    if(s.epoch===token){
      if(p.pendingCast&&p.pendingCast!==oldPendingCast)cancelFollow(p);
      else Object.assign(s,previous);
    }
    return false;
  }
  if(s.epoch!==token)return true;
  if(oldPendingCast&&p.pendingCast===oldPendingCast){p.pendingCast=null;p.moveTarget=null;}
  if(skill){const epochs=skillEpochs.get(p)??{};epochs[skill]=token;skillEpochs.set(p,epochs);}
  if(p.dash&&p.dash!==oldDash)p.dash.followEpoch=token;
  for(const pr of room.projectiles.slice(start))if(pr.ownerId===p.id&&pr.sourceTag==='skill')pr.followEpoch??=token;
  // An explicitly targeted hostile cast must not resume an unrelated attack
  // while awaiting its actual impact (including a target dying before impact).
  if(targeted&&preferred){
    if(p.attackTargetId&&p.attackTargetId!==preferred){
      p.attackTargetId=null;p.moveTarget=null;p.attackMoveTarget=null;
      p.aaWindup=0;p.aaWindupTargetId=null;p.aaEmpoweredSnapshot=false;
    }
    return true;
  }
  const walkingOrder=!p.attackTargetId&&!!(p.moveTarget||p.attackMoveTarget);
  if(!walkingOrder&&!p.attackTargetId&&!s.pending&&s.recent&&room.time-s.recent.time<=RECENT_ATTACK_WINDOW_SECONDS){
    const target=room.getUnit(s.recent.id);
    if(valid(room,p,target))s.pending=target.id;
  }
  return true;
}
export function noteSkillHit(room:GameRoomContext,p:PlayerEntity,target:CombatUnit,preferLatest=false):boolean{
  const s=get(p),epoch=contexts.get(p);
  if(!s.active||epoch!==s.epoch||!p.alive||p.ccHardRemaining>0||p.charm||p.rootRemaining>0||p.knockback||target.kind!=='player'||!valid(room,p,target))return false;
  if(s.targeted&&s.preferred&&target.id!==s.preferred)return false;
  if(!preferLatest&&target.id!==s.preferred&&s.locked&&s.locked!==target.id)return false;
  s.pending=target.id;s.locked=target.id;
  // Refresh the recent target immediately, so a subsequent mobility/buff
  // skill cannot restore a stale attack while the current dash is finishing.
  s.recent={id:target.id,time:room.time};
  return true;
}
// Losing the previous combat target must not invalidate an independent
// committed skill that has yet to reach its newly aimed target.
export function loseFollowTarget(p:PlayerEntity,id:string):void{
  const s=get(p);
  if(s.pending===id||s.locked===id)cancelFollow(p);
  else if(s.recent?.id===id)s.recent=undefined;
}
export function applyFollow(room:GameRoomContext,p:PlayerEntity):void{
  const s=get(p);if(!s.active||!s.pending||p.dash||p.viQCharging||p.ccHardRemaining>0||p.charm||p.rootRemaining>0||p.knockback||p.pendingCast||heroKitFor(p.championId)?.canAttack?.(p)===false)return;
  const target=room.getUnit(s.pending);s.pending=undefined;
  if(!valid(room,p,target)){cancelFollow(p);return;}
  if(target.kind!=='player'&&Math.hypot(target.x-p.x,target.y-p.y)>p.stats.range+target.radius)return;
  if(p.aaWindupTargetId&&p.aaWindupTargetId!==target.id){
    p.aaWindup=0;p.aaWindupTargetId=null;p.aaEmpoweredSnapshot=false;
    if(p.anim==='attack'){p.anim='idle';p.animTimer=0;}
  }
  p.attackTargetId=target.id;p.moveTarget=null;p.attackMoveTarget=null;p.resumeAttackOnlyInRange=target.kind!=='player';
}
