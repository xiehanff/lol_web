import {GROWTH_WEIGHTS,KILL_ASSIST_WINDOW,VAYNE_R,XP_REWARDS,TAKEDOWN_MANA_RESTORE_PCT,MULTIKILL_WINDOW_SECONDS,resourceTypeOf} from './champions.js';
import {heroKitFor} from './heroKits.js';
import {computeStats} from './combatStats.js';
import type {GrowthEvent} from './growthStats.js';
import type {CombatUnit,GameRoomContext,PlayerEntity,StructureEntity} from './types.js';

const labels:Record<GrowthEvent,string>={kill:'击杀成长',turretKill:'拆塔成长',assist:'助攻成长',turretAssist:'参与拆塔成长'};

function eligible(room:GameRoomContext,id:string,enemyOf:CombatUnit):PlayerEntity|undefined{
  const p=room.players.get(id);
  return p?.joined&&!p.trainingDummy&&p.team!==enemyOf.team?p:undefined;
}
export function awardGrowth(room:GameRoomContext,p:PlayerEntity,type:GrowthEvent):void{
  const hp=p.stats.maxHp,mp=p.stats.maxMp;
  switch(type){
    case 'kill':p.kills++;break;
    case 'assist':p.assists++;break;
    case 'turretKill':p.turretKills++;break;
    case 'turretAssist':p.turretAssists++;break;
  }
  computeStats(p,room);
  if(p.alive){
    p.hp=Math.min(p.stats.maxHp,p.hp+Math.max(0,p.stats.maxHp-hp));
    p.mp=Math.min(p.stats.maxMp,p.mp+Math.max(0,p.stats.maxMp-mp));
  }
  room.addPlayerXp(p,XP_REWARDS.eventBonus[type]);
  if((type==='kill'||type==='assist')&&p.alive&&resourceTypeOf(p.championId)==='mana'&&p.stats.maxMp>0){
    const before=p.mp;
    p.mp=Math.min(p.stats.maxMp,p.mp+p.stats.maxMp*TAKEDOWN_MANA_RESTORE_PCT);
    const restored=Math.round(p.mp-before);
    if(restored>0)room.emitEffect({kind:'text',x:p.x,y:p.y-45,text:'蓝量 +'+restored,color:'#8bcaff'},{subjectId:p.id});
  }
  room.emitEffect({kind:'text',x:p.x,y:p.y-70,text:labels[type]+' +'+GROWTH_WEIGHTS[type]+' · EXP +'+XP_REWARDS.eventBonus[type],color:'#f5d68a'},{subjectId:p.id});
}
export function recordControlContribution(room:GameRoomContext,target:CombatUnit,sourceId?:string):void{
  if(target.kind!=='player'||!sourceId||!eligible(room,sourceId,target))return;
  target.recentAssistants.set(sourceId,room.time);
}

/** One reward per hero for each death. Damage credit supplies killer fallback;
 * CC-only contributors are eligible for assist but never become the killer. */
export function awardChampionTakedown(room:GameRoomContext,killer:CombatUnit|null,victim:PlayerEntity):{killer:PlayerEntity|null;assistants:PlayerEntity[];multiKill:number}{
  let championKiller=killer?.kind==='player'?eligible(room,killer.id,victim)??null:null;
  if(!championKiller){
    let latest=-Infinity;
    for(const [id,time] of victim.recentDamagers){
      if(room.time-time>KILL_ASSIST_WINDOW||time<latest)continue;
      const p=eligible(room,id,victim);
      if(p){latest=time;championKiller=p;}
    }
  }
  const assistants:PlayerEntity[]=[];
  let multiKill=0;
  if(championKiller){
    const previous=championKiller.lastChampionKillTime;
    championKiller.multiKillCount=previous!==undefined&&room.time-previous<=MULTIKILL_WINDOW_SECONDS?championKiller.multiKillCount+1:1;
    championKiller.lastChampionKillTime=room.time;multiKill=championKiller.multiKillCount<=5?championKiller.multiKillCount:0;
    awardGrowth(room,championKiller,'kill');heroKitFor(championKiller.championId)?.onTakedown?.(room,championKiller,victim,'kill');
  }
  const participants=new Map(victim.recentDamagers);
  for(const [id,time] of victim.recentAssistants)participants.set(id,Math.max(time,participants.get(id)??-Infinity));
  for(const [id,last] of participants){
    const p=eligible(room,id,victim);
    if(!p||room.time-last>KILL_ASSIST_WINDOW)continue;
    if(p.id!==championKiller?.id){assistants.push(p);awardGrowth(room,p,'assist');heroKitFor(p.championId)?.onTakedown?.(room,p,victim,'assist');}
    const damageTime=victim.recentDamagers.get(id);
    if(p.championId==='vayne'&&p.vayneRRemaining>0&&damageTime!==undefined&&room.time-damageTime<=VAYNE_R.takedownWindow){
      p.vayneRRemaining=Math.min(p.vayneRMaxDuration,p.vayneRRemaining+VAYNE_R.takedownExtend);
      room.emitEffect({kind:'text',x:p.x,y:p.y-54,text:'终极时刻 延长!',color:'#c084fc'},{subjectId:p.id});
    }
  }
  for(const p of room.players.values())p.recentVictimsDamaged.delete(victim.id);
  victim.recentAssistants.clear();
  victim.recentDamagers.clear();
  return {killer:championKiller,assistants,multiKill};
}

/** Damage history belongs to one tower's lifetime. Protected/zero hits never register.
 * Minion last hits cause only participation awards. Nexus destruction is not a tower. */
export function awardTurretDestroy(room:GameRoomContext,killer:CombatUnit|null,turret:StructureEntity):void{
  if(turret.structureType!=='turret')return;
  const last=killer?.kind==='player'?eligible(room,killer.id,turret):undefined;
  if(last){awardGrowth(room,last,'turretKill');heroKitFor(last.championId)?.onStructureTakedown?.(room,last,turret,'turretKill');}
  for(const id of turret.contributors){
    const p=eligible(room,id,turret);
    if(p&&p.id!==last?.id){awardGrowth(room,p,'turretAssist');heroKitFor(p.championId)?.onStructureTakedown?.(room,p,turret,'turretAssist');}
  }
  turret.contributors.clear();
}
