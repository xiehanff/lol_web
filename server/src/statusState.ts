import {summonerGhostRemaining} from './summonerSpells.js';
import {heroKitFor,isUntargetable} from './heroKits.js';
import type {CombatStatusKind,SnapshotStatus} from './protocol.js';
import type {MinionEntity,PlayerEntity} from './types.js';

export function buildStatuses(unit:PlayerEntity|MinionEntity):SnapshotStatus[]{
  if(!unit.alive)return [];
  const status:SnapshotStatus[]=[];
  const timer=(kind:CombatStatusKind,remaining:number)=>{
    if(remaining>0)status.push({kind,...(Number.isFinite(remaining)?{remaining}: {})});
  };
  if(unit.ccHardType)timer(unit.ccHardType,unit.ccHardRemaining);
  timer('root',unit.rootRemaining);
  if(unit.charm)timer('charm',unit.charm.remaining);
  timer('blind',unit.blindRemaining??0);
  timer('slow',unit.slowRemaining);
  timer('as_slow',unit.asSlowRemaining);
  if(unit.kind==='player'){
    timer('silence',unit.silenceRemaining);
    if(unit.unstoppable)status.push({kind:'unstoppable'});
    if(isUntargetable(unit))status.push({kind:'untargetable'});
    if((heroKitFor(unit.championId)?.minHealth?.(unit)??0)>0)status.push({kind:'undying'});
    if(unit.attackDamageReduction&&unit.attackDamageReduction.remaining>0)status.push({kind:'ad_down',amount:Math.round(unit.attackDamageReduction.amount),remaining:unit.attackDamageReduction.remaining});
    if(unit.resistanceBuff&&unit.resistanceBuff.remaining>0)status.push({kind:'resistance',amount:unit.resistanceBuff.amount,remaining:unit.resistanceBuff.remaining});
    const ghost=summonerGhostRemaining(unit),haste=Math.max(unit.hasteRemaining,ghost);
    if(unit.exhaust&&unit.exhaust.remaining>0)status.push({kind:'exhaust',remaining:unit.exhaust.remaining});
    if(unit.moveSpeedBonusActive||haste>0)status.push({kind:'haste',...(haste>0?{remaining:haste}:{})});
    for(const kind of ['shield','magicShield','controlShield'] as const){
      const shields=unit.shields.filter(s=>(s.blocksControl?'controlShield':s.magicOnly?'magicShield':'shield')===kind&&s.amount>0&&s.remaining>0);
      if(!shields.length)continue;
      const amount=Math.round(shields.reduce((n,s)=>n+s.amount,0)),remaining=Math.max(...shields.map(s=>s.remaining));
      status.push({kind,amount,...(Number.isFinite(remaining)?{remaining}:{})});
    }
  }
  return status;
}
