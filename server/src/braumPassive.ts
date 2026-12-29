import config from './config/braum.json' with {type:'json'};
import {applyCC,applyDamage} from './combat.js';
import type {Team} from './protocol.js';
import type {CombatUnit,GameRoomContext,PlayerEntity} from './types.js';

const P=config.skills.P.params;
export const BRAUM_PASSIVE_MAX_STACKS=P.stackCount;
type Mark={ownerId:string;count:number;expires:number;immuneUntil:number};
// Key by target life, never by a reusable id. Team-wide proc immunity prevents
// multiple Braums (or the same Braum after respawn) chaining repeated stuns.
const marks=new WeakMap<PlayerEntity['heroState'],Partial<Record<Team,Mark>>>();
export function braumStacksFor(target:CombatUnit|null,team:Team,time:number):number|undefined{
  if(target?.kind!=='player'||!target.alive||target.team===team)return undefined;
  const mark=marks.get(target.heroState)?.[team];
  return mark&&mark.count>0&&mark.expires>time&&mark.immuneUntil<=time?mark.count:undefined;
}
export function addBraumStack(room:GameRoomContext,p:PlayerEntity,target:CombatUnit,canStart:boolean):void{
  if(!p.alive||!p.joined||target.kind!=='player'||!target.alive||target.team===p.team)return;
  let teamMarks=marks.get(target.heroState);
  if(!teamMarks){if(!canStart)return;teamMarks={};marks.set(target.heroState,teamMarks);}
  let mark=teamMarks[p.team];
  if(mark&&mark.immuneUntil>room.time)return;
  if(!mark||mark.count<=0||mark.expires<=room.time){
    if(!canStart)return;
    mark={ownerId:p.id,count:0,expires:room.time+P.duration,immuneUntil:0};
    teamMarks[p.team]=mark;
  }
  // Exactly one allied-damage hook owns a mark. Another Braum may contribute
  // his own Q/AA but normal ally attacks never create or duplicate a stack.
  if(!canStart&&mark.ownerId!==p.id)return;
  if(canStart)mark.ownerId=p.id;
  mark.count++;
  mark.expires=room.time+P.duration;
  if(mark.count<P.stackCount)return;
  mark.count=0;mark.immuneUntil=room.time+P.immuneDuration;
  applyDamage(room,p,target,P.baseDamage+P.damagePerLevel*(p.level-1),'magic','passive');
  if(target.alive)applyCC(room,target,'stun',P.stunDuration,0,p.id);
  room.emitEffect({kind:'hero_area',visual:'braum_p',x:target.x,y:target.y,radius:target.radius,color:'#baf0ff'},target.kind==='player'?{subjectId:target.id}:undefined);
}

export function clearBraumMarks(room:GameRoomContext,p:PlayerEntity):void{
  for(const target of room.players.values()){
    const mark=marks.get(target.heroState)?.[p.team];
    if(mark?.ownerId===p.id){mark.count=0;mark.expires=0;}
  }
}
