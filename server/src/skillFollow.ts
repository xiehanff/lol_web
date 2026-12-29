import type {CombatUnit,GameRoomContext,PlayerEntity} from './types.js';
import {RECENT_ATTACK_WINDOW_SECONDS} from './champions.js';
import {heroKitFor} from './heroKits.js';
import {getStructureInvulnerable} from './combatStats.js';

type FollowState={epoch:number;active:boolean;recent?:{id:string;time:number};pending?:string;locked?:string};
const state=new WeakMap<PlayerEntity,FollowState>();
const contexts=new WeakMap<PlayerEntity,number|null>();

function get(p:PlayerEntity):FollowState{let s=state.get(p);if(!s){s={epoch:0,active:false};state.set(p,s);}return s;}
export function cancelFollow(p:PlayerEntity):void{const s=get(p);s.epoch++;s.active=false;s.pending=undefined;s.locked=undefined;}
export function resetFollow(p:PlayerEntity):void{cancelFollow(p);get(p).recent=undefined;}
export function recentAttackTargetId(room:GameRoomContext,p:PlayerEntity):string|undefined{const r=get(p).recent;return r&&room.time-r.time<=RECENT_ATTACK_WINDOW_SECONDS?r.id:undefined;}
export function recordPrimaryAttack(room:GameRoomContext,p:PlayerEntity,target:CombatUnit):void{
  if(p.alive&&target.alive&&target.team!==p.team)get(p).recent={id:target.id,time:room.time};
}
function valid(room:GameRoomContext,p:PlayerEntity,target:CombatUnit|null):target is CombatUnit{
  return !!target?.alive&&target.team!==p.team&&(target.kind!=='player'||room.isEnemyVisibleToTeam(target,p.team))&&(target.kind!=='structure'||!getStructureInvulnerable(room,target));
}
export function captureFollowEpoch(p:PlayerEntity):number|null{
  if(contexts.has(p))return contexts.get(p)??null;
  const s=get(p);return s.active?s.epoch:null;
}
export function withFollowEpoch<T>(p:PlayerEntity,epoch:number|null,fn:()=>T):T{
  const had=contexts.has(p),before=contexts.get(p);contexts.set(p,epoch);
  try{return fn();}finally{if(had)contexts.set(p,before??null);else contexts.delete(p);}
}
export function executeWithFollow(room:GameRoomContext,p:PlayerEntity,fn:()=>boolean):boolean{
  const s=get(p),oldActive=s.active,oldPending=s.pending,oldLocked=s.locked;
  s.active=true;s.pending=undefined;s.locked=undefined;
  const token=s.epoch,start=room.projectiles.length;
  const result=withFollowEpoch(p,token,fn);
  if(!result){
    if(s.epoch===token){s.active=oldActive;s.pending=oldPending;s.locked=oldLocked;}
    return false;
  }
  if(s.epoch!==token)return true;
  for(const pr of room.projectiles.slice(start))if(pr.ownerId===p.id&&pr.sourceTag==='skill')pr.followEpoch??=token;
  // A self-buff or other cast that preserves the current movement order must
  // not turn the hero around merely because an earlier attack was recorded.
  // Real skill hits still set pending through noteSkillHit.
  const walkingOrder=!p.attackTargetId&&!!(p.moveTarget||p.attackMoveTarget);
  if(!walkingOrder&&!p.attackTargetId&&!s.pending&&s.recent&&room.time-s.recent.time<=RECENT_ATTACK_WINDOW_SECONDS){
    const target=room.getUnit(s.recent.id);
    if(valid(room,p,target))s.pending=target.id;
  }
  return true;
}
export function noteSkillHit(room:GameRoomContext,p:PlayerEntity,target:CombatUnit,preferLatest=false):boolean{
  const s=get(p),epoch=captureFollowEpoch(p);
  if(!s.active||epoch!==s.epoch||!p.alive||p.ccHardRemaining>0||p.charm||p.rootRemaining>0||target.kind!=='player'||!valid(room,p,target))return false;
  if(!preferLatest&&s.locked&&valid(room,p,room.getUnit(s.locked)))return false;
  s.pending=target.id;s.locked=target.id;return true;
}
export function applyFollow(room:GameRoomContext,p:PlayerEntity):void{
  const s=get(p);if(!s.active||!s.pending||p.dash||p.viQCharging||p.ccHardRemaining>0||p.charm||p.rootRemaining>0||p.pendingCast||heroKitFor(p.championId)?.canAttack?.(p)===false)return;
  const target=room.getUnit(s.pending);s.pending=undefined;
  if(!valid(room,p,target)){cancelFollow(p);return;}
  if(target.kind!=='player'&&Math.hypot(target.x-p.x,target.y-p.y)>p.stats.range+target.radius)return;
  p.attackTargetId=target.id;p.moveTarget=null;p.attackMoveTarget=null;p.resumeAttackOnlyInRange=target.kind!=='player';
}
