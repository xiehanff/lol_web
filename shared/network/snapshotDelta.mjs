// Version 1 snapshot codec. Input is an already fog-filtered, immutable snapshot
// DTO. Object undefined is treated as missing, as in JSON.stringify.
export const SNAPSHOT_PROTOCOL_VERSION=2;
const COLLECTIONS=['players','scoreboard','minions','structures','projectiles','zones','relics'];
const EVENT_KEYS=['effects','projectileEnds'];
const COLLECTION_SET=new Set(COLLECTIONS);
const rootSkip=new Set([...COLLECTIONS,...EVENT_KEYS,'tick']);
const object=v=>v!==null&&typeof v==='object'&&!Array.isArray(v);
const dict=()=>Object.create(null);
const emptyPatch=()=>[dict(),[]];
const value=v=>typeof v==='number'&&!Number.isFinite(v)?null:v;
const nestedFields=new Set(['skills','stats','summonerSpells','prediction']);
const skillKeys=new Set(['Q','W','E','R','D','F']);

function equal(a,b){
  if(a===b)return true;
  if(a===null||b===null||typeof a!=='object'||typeof b!=='object')return value(a)===value(b);
  if(Array.isArray(a)&&Array.isArray(b)){
    if(a.length!==b.length)return false;
    for(let i=0;i<a.length;i++)if(!equal(a[i],b[i]))return false;
    return true;
  }
  if(!object(a)||!object(b))return false;
  for(const k of Object.keys(a))if(!equal(a[k],b[k]))return false;
  for(const k of Object.keys(b))if(a[k]===undefined&&b[k]!==undefined)return false;
  return true;
}
// Fields that are small, stable-row objects get nested patches instead of
// sending a whole skill tree when only one cooldown changes.
function fields(before,after,depth=0,skip=undefined){
  if(before===after)return null;
  let patch=null;
  for(const k of Object.keys(after)){
    if(skip?.has(k))continue;
    const a=before[k],b=after[k];
    if(b===undefined||a===b)continue;
    if(b===null||a===null||typeof b!=='object'||typeof a!=='object'){
      if(value(a)!==value(b)){patch??=emptyPatch();patch[0][k]=value(b);}
      continue;
    }
    // Only recurse into explicitly known large records and skill slots.
    // Geometry, marks and arbitrary nested data remain atomic.
    if(object(a)&&object(b)&&(depth===0&&nestedFields.has(k)||depth===1&&skillKeys.has(k))){
      const child=fields(a,b,depth+1);
      if(child){
        patch??=emptyPatch();
        (patch[2]??=dict())[k]=['O',child];
      }
      continue;
    }
    if(k==='statuses'&&Array.isArray(a)&&Array.isArray(b)&&a.length===b.length){
      // Stable ordered status identities allow patching only timers/amounts.
      let stable=true;
      for(let i=0;i<a.length;i++)if(!object(a[i])||!object(b[i])||a[i].kind!==b[i].kind){stable=false;break;}
      if(stable){
        let updates;
        for(let i=0;i<a.length;i++){
          const child=fields(a[i],b[i],2);
          if(child)(updates??=[]).push([i,child]);
        }
        if(updates){
          patch??=emptyPatch();
          (patch[2]??=dict())[k]=['A',updates];
        }
        continue;
      }
    }
    if(!equal(a,b)){patch??=emptyPatch();patch[0][k]=value(b);}
  }
  for(const k of Object.keys(before)){
    if(!skip?.has(k)&&before[k]!==undefined&&after[k]===undefined){
      patch??=emptyPatch();patch[1].push(k);
    }
  }
  return patch;
}
function applyFields(before,patch){
  if(!patch)return before;
  const [set,unset,children]=patch,next={...before,...set};
  for(const k of unset)delete next[k];
  if(children)for(const k of Object.keys(children)){
    const [type,updates]=children[k];
    if(type==='O'&&object(before[k]))next[k]=applyFields(before[k],updates);
    else if(type==='A'&&Array.isArray(before[k])){
      const rows=before[k].slice();
      for(const [i,child] of updates){
        if(!Number.isSafeInteger(i)||i<0||i>=rows.length)throw Error('invalid status index');
        rows[i]=applyFields(rows[i],child);
      }
      next[k]=rows;
    }else throw Error('invalid nested patch');
  }
  return next;
}
function index(rows){
  const map=new Map();
  for(const row of rows){
    if(!object(row)||typeof row.id!=='string'&&typeof row.id!=='number'||map.has(row.id))return undefined;
    map.set(row.id,row);
  }
  return map;
}
// Explicit provenance for a view produced by an authority-owned common
// collection plus sparse personalized overlays. Weak keys release old views
// when per-socket baselines are replaced; never key by entity ID alone.
const collectionViews=new WeakMap();
const commonCollections=new WeakSet();
// The source guarantees that these are complete per-view-safe common
// collections; their pair is cached as one unit, so no row-level WeakMap
// lookup/entry is necessary during the common pass.
export function registerCommonCollection(rows){commonCollections.add(rows);}
export function registerCollectionView(view,base,overlays){
  if(view===base)return;
  if(view.length!==base.length||!Array.isArray(overlays))throw Error('invalid collection provenance');
  let oi=0;
  for(let i=0;i<view.length;i++){
    const personalized=overlays[oi]===i;
    if(personalized){
      if(view[i].id!==base[i].id)throw Error('overlay changed entity identity');
      oi++;
    }else if(view[i]!==base[i])throw Error('undeclared personalized row');
  }
  if(oi!==overlays.length)throw Error('invalid overlay index');
  registerCommonCollection(base);
  collectionViews.set(view,{base,overlays});
}

// Tick-local cache only reuses physically identical DTO references; no ID-
// based cross-view caching. Cache array indexes only when membership changes.
export class TickDiffCache{
  // This cache is destroyed after one broadcast tick. Strong Maps avoid
  // ephemeron/WeakMap overhead without retaining any previous tick history.
  pairs=new Map();
  indexes=new Map();
  arrayPairs=new Map();
  collectionHits=0;
  overlayCollections=0;
  overlayRowsCompared=0;
  directCommonRows=0;
  mapsBuilt=0;
  stableArrays=0;
  row(before,after){
    if(before===after)return null;
    const entry=this.pairs.get(before);
    if(entry?.after===after)return entry.patch;
    const previous=entry?.others?.get(after);
    if(previous!==undefined)return previous;
    const fieldsPatch=fields(before,after);
    const patch=fieldsPatch?[after.id,...fieldsPatch]:null;
    if(entry)(entry.others??=new Map()).set(after,patch);
    else this.pairs.set(before,{after,patch});
    return patch;
  }
  rows(before,after){
    if(!Array.isArray(before)||!Array.isArray(after))return undefined;
    const entry=this.arrayPairs.get(before);
    if(entry?.after===after){this.collectionHits++;return entry.delta;}
    if(entry?.others?.has(after)){this.collectionHits++;return entry.others.get(after);}
    const delta=this.overlayRows(before,after)??rowsDelta(before,after,this);
    if(entry)(entry.others??=new Map()).set(after,delta);
    else this.arrayPairs.set(before,{after,delta});
    return delta;
  }
  overlayRows(before,after){
    const old=collectionViews.get(before),next=collectionViews.get(after);
    if(!old&&!next)return undefined;
    const baseBefore=old?.base??before,baseAfter=next?.base??after;
    // Common diff is computed once even if every viewer has different marks.
    const common=this.rows(baseBefore,baseAfter);
    if(!common||common[0].length||common[2].length||common[3]||before.length!==after.length)return undefined;
    const a=old?.overlays??[],b=next?.overlays??[],update=[];
    let ai=0,bi=0,ui=0;
    for(let i=0;i<after.length;i++){
      const shared=common[1][ui];
      const matched=shared?.[0]===after[i].id;
      if(matched)ui++;
      const personalized=a[ai]===i||b[bi]===i;
      if(a[ai]===i)ai++;
      if(b[bi]===i)bi++;
      if(personalized){
        this.overlayRowsCompared++;
        const patch=this.row(before[i],after[i]);
        if(patch)update.push(patch);
      }else if(matched)update.push(shared);
    }
    this.overlayCollections++;
    return [[],update,[],null];
  }
  index(rows){
    if(this.indexes.has(rows))return this.indexes.get(rows);
    const map=index(rows);this.mapsBuilt++;this.indexes.set(rows,map);return map;
  }
}
function rowsDelta(before,after,cache){
  if(!Array.isArray(before)||!Array.isArray(after))return undefined;
  const update=[];
  // The overwhelming majority of authoritative ticks preserve row order.
  // Zip directly, with no maps, order arrays or spread/filter allocations.
  if(before===after)return [[],[],[],null];
  let stable=before.length===after.length;
  if(stable)for(let i=0;i<before.length;i++){
    if(!object(before[i])||!object(after[i])||before[i].id!==after[i].id||
      typeof before[i].id!=='string'&&typeof before[i].id!=='number'){stable=false;break;}
  }
  const useCommon=!!cache&&commonCollections.has(before)&&commonCollections.has(after);
  const row=(a,b)=>{
    if(cache&&!useCommon)return cache.row(a,b);
    if(useCommon)cache.directCommonRows++;
    const patch=fields(a,b);return patch?[b.id,...patch]:null;
  };
  if(stable){
    if(cache)cache.stableArrays++;
    for(let i=0;i<after.length;i++){
      const patch=row(before[i],after[i]);if(patch)update.push(patch);
    }
    return [[],update,[],null];
  }
  const old=cache?cache.index(before):index(before),next=cache?cache.index(after):index(after);
  if(!old||!next)return undefined;
  const insert=[],remove=[];
  for(const [id,b] of next){
    if(!old.has(id)){insert.push(b);continue;}
    const patch=row(old.get(id),b);if(patch)update.push(patch);
  }
  for(const id of old.keys())if(!next.has(id))remove.push(id);
  const expected=[];
  for(const id of old.keys())if(next.has(id))expected.push(id);
  for(const b of insert)expected.push(b.id);
  let i=0,order=null;
  for(const id of next.keys())if(expected[i++]!==id){order=[...next.keys()];break;}
  return [insert,update,remove,order];
}
function applyRows(before,[insert,update,remove,order]){
  // Stable row order is also the hot receive path. Use an ID lookup once if
  // needed for updating, but avoid full map reconstruction on empty deltas.
  if(!insert.length&&!remove.length&&!order){
    if(!update.length)return before;
    // Updates emitted for stable collections follow the existing row order.
    let i=0;
    const next=before.slice();
    for(const [id,...patch] of update){
      while(i<next.length&&next[i].id!==id)i++;
      if(i===next.length)throw Error('unknown or unordered update id');
      next[i]=applyFields(next[i],patch);i++;
    }
    return next;
  }
  const rows=index(before);
  if(!rows)throw Error('invalid collection baseline');
  for(const id of remove)if(!rows.delete(id))throw Error('invalid removal');
  for(const b of insert){if(rows.has(b.id))throw Error('duplicate insertion');rows.set(b.id,b);}
  for(const [id,...patch] of update){
    if(!rows.has(id))throw Error('unknown update id');
    rows.set(id,applyFields(rows.get(id),patch));
  }
  if(order){
    if(order.length!==rows.size||new Set(order).size!==rows.size||order.some(id=>!rows.has(id)))throw Error('invalid order');
    return order.map(id=>rows.get(id));
  }
  return [...rows.values()];
}
export function diffSnapshot(before,after,cache){
  const arrays=dict();
  const patch=fields(before,after,0,rootSkip)??emptyPatch();
  for(const key of COLLECTIONS){
    if(before[key]!==undefined&&after[key]!==undefined){
      const d=cache?cache.rows(before[key],after[key]):rowsDelta(before[key],after[key]);
      if(d){
        if(d[0].length||d[1].length||d[2].length||d[3])arrays[key]=d;
        continue;
      }
    }
    if(!equal(before[key],after[key])){
      if(after[key]===undefined)patch[1].push(key);
      else patch[0][key]=after[key];
    }
  }
  // Nonempty frame-local events must never be implicitly retained.
  for(const key of EVENT_KEYS){
    if(Array.isArray(before[key])&&!before[key].length&&Array.isArray(after[key])&&!after[key].length)continue;
    if(after[key]!==undefined)patch[0][key]=after[key];
    else if(before[key]!==undefined)patch[1].push(key);
  }
  return [patch,arrays];
}
export function patchSnapshot(before,tick,[patch,arrays]){
  // Always create a new root, including on an empty root patch.
  const after={...applyFields(before,patch)};
  for(const key of Object.keys(arrays)){
    if(!COLLECTION_SET.has(key))throw Error('invalid collection');
    after[key]=applyRows(before[key],arrays[key]);
  }
  after.tick=tick;
  return after;
}
/** A server-side send skip must not advance the committed baseline. Request
 * a keyframe explicitly on resync; the same epoch stays monotonically ordered. */
export class SnapshotSender{
  constructor(keyframeTicks=60){this.period=keyframeTicks;this.reset(0);}
  reset(epoch){this.epoch=epoch;this.base=undefined;this.keyTick=-Infinity;this.keyRequested=false;}
  forceKeyframe(epoch=this.epoch){if(epoch===this.epoch)this.keyRequested=true;}
  prepare(snapshot,cache){
    const key=this.keyRequested||!this.base||snapshot.tick<=this.base.tick||snapshot.tick-this.keyTick>=this.period;
    const packet=key?['K',this.epoch,snapshot.tick,snapshot]:
      ['D',this.epoch,snapshot.tick,this.base.tick,diffSnapshot(this.base,snapshot,cache)];
    return {packet,commit:()=>{
      this.base=snapshot;
      if(key){this.keyTick=snapshot.tick;this.keyRequested=false;}
    }};
  }
}
export class SnapshotReceiver{
  constructor(){this.reset();}
  reset(){this.epoch=-1;this.base=undefined;this.lastTick=-Infinity;this.needKeyframe=false;this.requestEpoch=-1;this.requestSent=false;}
  invalidate(epoch=this.epoch){
    this.base=undefined;
    if(!this.needKeyframe||epoch>this.requestEpoch){this.requestEpoch=epoch;this.requestSent=false;}
    this.needKeyframe=true;
  }
  /** Reliable client sends this once immediately; retry on timeout, or
   * recover on the next keyframe. Old packets never trigger it. */
  takeKeyframeRequest(){
    if(!this.needKeyframe||this.requestSent)return undefined;
    this.requestSent=true;return {epoch:this.requestEpoch,lastTick:Number.isFinite(this.lastTick)?this.lastTick:null};
  }
  receive(packet){
    if(!Array.isArray(packet)){this.invalidate();return undefined;}
    const [kind,epoch,tick]=packet;
    if(!Number.isSafeInteger(epoch)||epoch<0||!Number.isSafeInteger(tick)||tick<0){this.invalidate();return undefined;}
    if(epoch<this.epoch||epoch<this.requestEpoch||epoch===this.epoch&&tick<=this.lastTick)return undefined;
    if(kind==='K'){
      if(packet.length!==4||!object(packet[3])||packet[3].type!=='snapshot'||packet[3].tick!==tick){this.invalidate(epoch);return undefined;}
      this.epoch=epoch;this.base=packet[3];this.lastTick=tick;this.needKeyframe=false;this.requestSent=false;this.requestEpoch=-1;
      return this.base;
    }
    if(kind!=='D'||packet.length!==5||epoch!==this.epoch||!this.base||packet[3]!==this.base.tick){this.invalidate(epoch);return undefined;}
    try{
      const next=patchSnapshot(this.base,tick,packet[4]);
      this.base=next;this.lastTick=tick;return next;
    }catch{this.invalidate(epoch);return undefined;}
  }
}
