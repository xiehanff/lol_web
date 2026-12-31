import type {Team} from './protocol.js';
import type {PlayerEntity} from './types.js';
import type {GameRoom} from './gameRoom.js';
import {hasSummonerMark} from './summonerSpells.js';
import {hasLeeQMark} from './leesinSkills.js';
import {BRAUM_PASSIVE_MAX_STACKS,braumStacksFor} from './braumPassive.js';

type Marks={heroMark?:string;heroMarks?:string[];braumStacks?:number;braumMaxStacks?:number};
type CommonMarks={pre:string[];leona:boolean;braumStacks?:number;shared:Marks};
type PendingMarks={flags:number;braumStacks?:number};
const EMPTY:Marks={};
const SNOWBALL=1,LEE_Q=2,LEONA=4;
function makeMarks(list:string[],braumStacks?:number):Marks{
  if(!list.length&&!braumStacks)return EMPTY;
  return {...(list.length?{heroMark:list[0],heroMarks:list}:{}),...(braumStacks?{braumStacks,braumMaxStacks:BRAUM_PASSIVE_MAX_STACKS}:{})};
}

/** Tick-local mark cache. Index active team-wide marks by target once, not
 * every minion x viewer. No private mark enters the shared cache. The same
 * per-view fog-filtered loop calls the lookup after visibility has been checked. */
export function makeSnapshotMarkLookup(ctx:GameRoom,teamRoster:Record<Team,PlayerEntity[]>):(viewer:PlayerEntity,id:string)=>Marks{
  const caches={blue:new Map<string,CommonMarks>(),red:new Map<string,CommonMarks>()};
  for(const team of ['blue','red'] as const){
    const pending=new Map<string,PendingMarks>();
    const record=(id:string,flag:number,braumStacks?:number)=>{
      let item=pending.get(id);if(!item){item={flags:0};pending.set(id,item);}
      item.flags|=flag;if(braumStacks)item.braumStacks=braumStacks;
    };
    for(const p of teamRoster[team]){
      for(const slot of ['D','F'] as const){
        const id=p.summonerTargets[slot];if(id&&hasSummonerMark(p,id))record(id,SNOWBALL);
      }
      if(p.heroTarget&&hasLeeQMark(p,p.heroTarget))record(p.heroTarget,LEE_Q);
      if(p.championId==='leona')for(const [id,expiry] of p.heroMarks)if(expiry>ctx.time)record(id,LEONA);
    }
    // Braum passive applies only to heroes; the original helper rejects
    // minions/structures. Index only actual active stacks.
    for(const p of ctx.players.values()){
      const stacks=braumStacksFor(p,team,ctx.time);
      if(stacks)record(p.id,0,stacks);
    }
    for(const [id,{flags,braumStacks}] of pending){
      if(!ctx.getUnit(id)?.alive)continue;
      const pre:string[]=[];if(flags&SNOWBALL)pre.push('snowball');if(flags&LEE_Q)pre.push('leesin');
      const leona=!!(flags&LEONA);
      caches[team].set(id,{pre,leona,braumStacks,shared:makeMarks(leona?[...pre,'leona']:pre,braumStacks)});
    }
  }
  return (viewer,id)=>{
    const data=caches[viewer.team].get(id),shared=data?.shared??EMPTY;
    const privateActive=viewer.alive&&((viewer.heroMarks.get(id)??0)>ctx.time||
      viewer.heroTarget===id&&(viewer.heroState.challengeRemaining??0)>0);
    if(!privateActive)return shared;
    // Shared cache only contains alive targets; check an uncached private
    // target before constructing a mark, exactly as the original serializer.
    if(!data&&!ctx.getUnit(id)?.alive)return EMPTY;
    const mark=viewer.championId==='leesin'?'leesin_e':viewer.championId;
    if(shared.heroMarks?.includes(mark))return shared;
    return makeMarks(data?.leona?[...data.pre,mark,'leona']:[...(data?.pre??[]),mark],data?.braumStacks);
  };
}
