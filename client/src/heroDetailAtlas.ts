import {decodeAtlas,releaseAtlas,type DecodedAtlas} from './decodedAtlas';
import {fitsTexture} from './textureCapability';
import {artUrl,ASSET_TIMEOUT_MS} from './assetLoading';
import type {ChampionId} from './protocol';
export const DETAIL_DENSITY=4;
const MAX_DECODED_BYTES=160*1024*1024;
const MAX_ACTIVE=2;
export interface DetailSpec{id:ChampionId;cell:number;columns:number;revision:string}
type Job={spec:DetailSpec;key:string;bytes:number;cancelDownload?:()=>void;cancelled?:boolean};
type Cached={job:Job;atlas:DecodedAtlas};
const atlases=new Map<ChampionId,Cached>();
const active=new Map<string,Job>();
let wanted=new Map<ChampionId,Job>();
let attempted=new Set<string>();
let signature='';
let current:Promise<void>=Promise.resolve();
let complete:(()=>void)|undefined;
let textureLimit=Infinity;
let background=false;
/** Configured from the actual Phaser renderer before the roster is selected. */
export function setHeroDetailTextureLimit(limit:number):void{textureLimit=limit;}

export function heroDetailAtlas(id:ChampionId):DecodedAtlas|undefined{return atlases.get(id)?.atlas;}

/** One queue for all roster changes. Keep selected hero first, only retain
 * the latest roster, and reserve memory for obsolete in-flight decodes too. */
export function syncDetailAtlases(specs:readonly DetailSpec[],lowPriority=false):Promise<void>{
  background=lowPriority;
  let bytes=0;
  const chosen=new Map<ChampionId,Job>();
  for(const spec of specs){
    if(chosen.has(spec.id)||!fitsTexture(spec.cell*spec.columns,spec.cell*4,textureLimit))continue;
    const cost=spec.cell*spec.cell*spec.columns*4*4;
    if(bytes+cost>MAX_DECODED_BYTES)continue;
    bytes+=cost;
    chosen.set(spec.id,{spec,bytes:cost,key:JSON.stringify([spec.id,spec.cell,spec.columns,spec.revision])});
  }
  const next=(background?'low:':'normal:')+[...chosen.values()].map(job=>job.key).join(',');
  if(next===signature){
    if(complete||[...wanted.keys()].every(id=>atlases.has(id)))return current;
    // Explicit retry of a failed same-roster request: no automatic retry loop.
    attempted=new Set();current=new Promise<void>(resolve=>{complete=resolve;});pump();return current;
  }
  complete?.(); // superseded callers must not wait for obsolete work
  signature=next;wanted=chosen;attempted=new Set();
  for(const job of active.values())if(!isWanted(job))job.cancelDownload?.();
  for(const [id,cached] of atlases){
    if(!isWanted(cached.job)){atlases.delete(id);releaseAtlas(cached.atlas);}
  }
  current=new Promise<void>(resolve=>{complete=resolve;});
  pump();
  return current;
}

function isWanted(job:Job):boolean{return wanted.get(job.spec.id)?.key===job.key;}
function pump():void{
  let reserved=0;
  for(const job of active.values())reserved+=job.bytes;
  for(const cached of atlases.values())reserved+=cached.job.bytes;
  for(const job of wanted.values()){
    if(atlases.has(job.spec.id)||attempted.has(job.key)||active.has(job.key))continue;
    if(active.size>=(background?1:MAX_ACTIVE)||reserved+job.bytes>MAX_DECODED_BYTES)break;
    active.set(job.key,job);reserved+=job.bytes;
    void load(job).then(atlas=>finish(job,atlas),()=>finish(job));
  }
  if([...wanted.values()].every(job=>atlases.has(job.spec.id)||attempted.has(job.key))){
    complete?.();complete=undefined;
  }
}
function finish(job:Job,atlas?:DecodedAtlas):void{
  active.delete(job.key);
  if(isWanted(job)&&!job.cancelled){
    attempted.add(job.key);
    if(atlas)atlases.set(job.spec.id,{job,atlas});
  }else if(atlas)releaseAtlas(atlas);
  pump();
}

function load(job:Job):Promise<DecodedAtlas|undefined>{
  const {spec}=job;
  return new Promise(resolve=>{
    const im=new Image();
    let decoding=false,expired=false;
    const finish=(value?:DecodedAtlas)=>{
      clearTimeout(timer);im.onload=im.onerror=null;job.cancelDownload=undefined;
      if(expired&&value){releaseAtlas(value);value=undefined;}
      resolve(value);
    };
    const timer=setTimeout(()=>{
      expired=true;
      // Cancel a pending download. Once decode begins, retain its reservation
      // until it actually settles; a timeout cannot cancel createImageBitmap.
      if(!decoding){finish();im.removeAttribute('src');}
    },ASSET_TIMEOUT_MS);
    job.cancelDownload=()=>{job.cancelled=true;finish();im.removeAttribute('src');};
    im.onload=()=>{
      im.onload=im.onerror=null;
      if(!isWanted(job)||im.naturalWidth!==spec.cell*spec.columns||im.naturalHeight!==spec.cell*4){finish();return;}
      decoding=true;job.cancelDownload=undefined;
      void decodeAtlas(im).then(finish,()=>finish());
    };
    im.onerror=()=>finish();
    if(background)im.fetchPriority='low';
    im.src=artUrl('/art/'+spec.id+'-v2/detail.webp',spec.revision);
  });
}
