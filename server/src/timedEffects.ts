import type {MinionEntity,PlayerEntity} from './types.js';

type SlowEntry={pct:number;remaining:number};
type ResistEntry={amount:number;remaining:number;sourceId:string};
type SlowUnit=Pick<PlayerEntity|MinionEntity,'slowPct'|'slowRemaining'|'slows'|'asSlowPct'|'asSlowRemaining'|'asSlows'>;

/** Maintain a strict Pareto frontier: descending magnitude, ascending remaining time.
 * Any entry with <= magnitude and <= remaining is dominated and pruned immediately. */
function mergeFrontier<T extends {remaining:number}>(list:T[],entry:T,magnitude:(item:T)=>number):T[]{
  if(entry.remaining<=0||magnitude(entry)<=0)return list;
  const next=[...list,entry].filter(item=>item.remaining>0&&magnitude(item)>0);
  next.sort((a,b)=>magnitude(b)-magnitude(a)||b.remaining-a.remaining);
  const kept:T[]=[];
  for(const item of next){
    const prev=kept.at(-1);
    if(!prev){kept.push(item);continue;}
    if(magnitude(item)===magnitude(prev))continue;
    if(item.remaining<=prev.remaining)continue;
    kept.push(item);
  }
  return kept;
}

function hydrateSlow(entries:SlowEntry[]|undefined,pct:number,remaining:number):SlowEntry[]{
  if(entries&&entries.length>0)return entries;
  if(remaining>0&&pct>0)return [{pct,remaining}];
  return [];
}

function syncSlow(unit:SlowUnit,kind:'slow'|'asSlow',entries:SlowEntry[]):void{
  const kept=entries.filter(e=>e.remaining>0&&e.pct>0);
  if(kind==='slow'){
    unit.slows=kept;
    unit.slowPct=kept[0]?.pct??0;
    unit.slowRemaining=kept.length?kept[kept.length-1].remaining:0;
  }else{
    unit.asSlows=kept;
    unit.asSlowPct=kept[0]?.pct??0;
    unit.asSlowRemaining=kept.length?kept[kept.length-1].remaining:0;
  }
}

export function applySlow(unit:SlowUnit,pct:number,duration:number):void{
  const base=hydrateSlow(unit.slows,unit.slowPct,unit.slowRemaining);
  syncSlow(unit,'slow',mergeFrontier(base,{pct,remaining:duration},e=>e.pct));
}

export function applyAsSlow(unit:SlowUnit,pct:number,duration:number):void{
  const base=hydrateSlow(unit.asSlows,unit.asSlowPct,unit.asSlowRemaining);
  syncSlow(unit,'asSlow',mergeFrontier(base,{pct,remaining:duration},e=>e.pct));
}

export function tickSlows(unit:SlowUnit,dt:number):void{
  const base=hydrateSlow(unit.slows,unit.slowPct,unit.slowRemaining);
  if(!base.length&&unit.slowPct===0&&unit.slowRemaining===0)return;
  syncSlow(unit,'slow',base.map(e=>({pct:e.pct,remaining:e.remaining-dt})));
}

export function tickAsSlows(unit:SlowUnit,dt:number):void{
  const base=hydrateSlow(unit.asSlows,unit.asSlowPct,unit.asSlowRemaining);
  if(!base.length&&unit.asSlowPct===0&&unit.asSlowRemaining===0)return;
  syncSlow(unit,'asSlow',base.map(e=>({pct:e.pct,remaining:e.remaining-dt})));
}

export function clearSlows(unit:SlowUnit):void{
  unit.slows=[];unit.slowPct=0;unit.slowRemaining=0;
}

export function clearAsSlows(unit:SlowUnit):void{
  unit.asSlows=[];unit.asSlowPct=0;unit.asSlowRemaining=0;
}

function hydrateResist(p:PlayerEntity):ResistEntry[]{
  if(p.resistanceBuffs&&p.resistanceBuffs.length>0)return p.resistanceBuffs;
  if(p.resistanceBuff&&p.resistanceBuff.remaining>0&&p.resistanceBuff.amount>0)return [{...p.resistanceBuff}];
  return [];
}

function syncResist(p:PlayerEntity,entries:ResistEntry[]):void{
  const kept=entries.filter(e=>e.remaining>0&&e.amount>0);
  p.resistanceBuffs=kept;
  p.resistanceBuff=kept[0]?{...kept[0]}:undefined;
}

export function applyResistance(p:PlayerEntity,amount:number,duration:number,sourceId:string):void{
  if(!p.alive||amount<=0||duration<=0)return;
  const base=hydrateResist(p);
  syncResist(p,mergeFrontier(base,{amount,remaining:duration,sourceId},e=>e.amount));
}

export function tickResistances(p:PlayerEntity,dt:number):void{
  const base=hydrateResist(p);
  if(!base.length&&!p.resistanceBuff)return;
  syncResist(p,base.map(e=>({amount:e.amount,remaining:e.remaining-dt,sourceId:e.sourceId})));
}

export function clearResistances(p:PlayerEntity):void{
  p.resistanceBuffs=[];p.resistanceBuff=undefined;
}
