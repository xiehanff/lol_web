import {loadAssetJobs,type AssetProgress,type AssetJob} from './assetLoading';
import {loadWorldUnitArt} from './worldUnitArt';
import {loadViV2Art} from './viV2Sprite';
import {heroArtJobs} from './heroV2Sprites';
import {loadPixelEffectArt} from './fx/pixelEffectLayer';
import {loadTalonBladeArt} from './talonEffects';
import {loadYiBladeGlow} from './yiBladeGlow';
import type {ChampionId} from './protocol';

// A loading round has a locked roster. Only its base atlases are mandatory;
// spectators and new heroes cannot enter the active match.
const completed=new Set<string>();
function jobs(ids:readonly ChampionId[]):AssetJob[]{
  const heroes=new Set(ids);
  return [
    {label:'小兵、防御塔和水晶',load:loadWorldUnitArt},
    {label:'技能特效',load:loadPixelEffectArt},
    ...(heroes.has('talon')?[{label:'泰隆刀刃',load:loadTalonBladeArt}]:[]),
    ...(heroes.has('masteryi')?[{label:'易大师刀光',load:loadYiBladeGlow}]:[]),
    ...(heroes.has('vi')?[{label:'vi',load:loadViV2Art}]:[]),
    ...heroArtJobs().filter(job=>heroes.has(job.label as ChampionId)),
  ];
}
export function battleAssetsReady(ids:readonly ChampionId[]){return jobs(ids).every(job=>completed.has(job.label));}
export function loadBattleAssets(ids:readonly ChampionId[],progress?:(p:AssetProgress)=>void):Promise<AssetProgress>{
  return loadAssetJobs(jobs(ids).map(job=>({...job,load:async()=>{
    if(completed.has(job.label))return true;
    const ok=await job.load();if(ok)completed.add(job.label);return ok;
  }})),progress);
}
