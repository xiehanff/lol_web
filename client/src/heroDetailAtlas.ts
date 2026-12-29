import {decodeAtlas,releaseAtlas,type DecodedAtlas} from './decodedAtlas';
import type {ChampionId} from './protocol';
export const DETAIL_DENSITY=4;
const MAX_DECODED_BYTES=160*1024*1024;
export interface DetailSpec{id:ChampionId;cell:number;columns:number;revision:string}
const atlases=new Map<ChampionId,DecodedAtlas>();
const pending=new Map<ChampionId,Promise<boolean>>();
let wanted=new Set<ChampionId>();
let signature='';
let current:Promise<void>=Promise.resolve();
export function heroDetailAtlas(id:ChampionId):DecodedAtlas|undefined{return atlases.get(id);}
/** Request only the active roster (selected hero first), never decode every large sheet. */
export function syncDetailAtlases(specs:readonly DetailSpec[]):Promise<void>{
  let bytes=0;const chosen:DetailSpec[]=[];const seen=new Set<ChampionId>();
  for(const spec of specs){
    if(seen.has(spec.id))continue;seen.add(spec.id);
    const cost=spec.cell*spec.cell*spec.columns*4*4;
    if(bytes+cost>MAX_DECODED_BYTES)continue;
    bytes+=cost;chosen.push(spec);
  }
  const next=chosen.map(s=>s.id).sort().join(',');
  if(next===signature)return current;
  signature=next;wanted=new Set(chosen.map(s=>s.id));
  for(const [id,atlas] of atlases)if(!wanted.has(id)){atlases.delete(id);releaseAtlas(atlas);}
  current=(async()=>{for(let i=0;i<chosen.length&&signature===next;i+=2)await Promise.all(chosen.slice(i,i+2).map(load));})();
  return current;
}
function load(spec:DetailSpec):Promise<boolean>{
  if(atlases.has(spec.id))return Promise.resolve(true);
  const prev=pending.get(spec.id);if(prev)return prev;
  const promise=new Promise<boolean>(resolve=>{
    const im=new Image();
    let finished=false;
    const finish=(value?:DecodedAtlas)=>{if(finished){if(value)releaseAtlas(value);return;}finished=true;clearTimeout(timer);im.onload=im.onerror=null;if(value){if(wanted.has(spec.id))atlases.set(spec.id,value);else releaseAtlas(value);}resolve(!!value);};
    const timer=setTimeout(()=>finish(),20000);
    im.onload=()=>{if(im.naturalWidth!==spec.cell*spec.columns||im.naturalHeight!==spec.cell*4){finish();return;}
      void decodeAtlas(im).then(finish,()=>finish());};
    im.onerror=()=>finish();
    im.src='/art/'+spec.id+'-v2/detail.webp?rev='+encodeURIComponent(spec.revision)+'&density='+DETAIL_DENSITY;
  }).finally(()=>pending.delete(spec.id));
  pending.set(spec.id,promise);return promise;
}
