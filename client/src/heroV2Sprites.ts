/// <reference types="vite/client" />
import {decodeAtlas,releaseAtlas,type DecodedAtlas} from './decodedAtlas';
import type {ChampionId,ThemeColorDef} from './protocol';
import type {HeroPose} from './heroArt';
import {ART_DIRECTIONS,type ArtDirection} from './heroArtFrames';
import {validHeroV2Manifest,heroV2Column,heroV2SpriteSize,heroV2NativeCell,HERO_V2_ATLAS_DENSITY,type HeroV2Manifest} from './heroV2Manifest';
import type {BattleSprite} from './battleSprite';
import {DETAIL_DENSITY,heroDetailAtlas,syncDetailAtlases,type DetailSpec} from './heroDetailAtlas';
const manifests=new Map<ChampionId,HeroV2Manifest>();
const atlases=new Map<ChampionId,DecodedAtlas>();
const loads=new Map<ChampionId,Promise<boolean>>();
for(const m of Object.values(import.meta.glob<HeroV2Manifest>('./heroV2Manifests/*.json',{eager:true,import:'default'}))){
  if(validHeroV2Manifest(m)){manifests.set(m.id,m);}
}
export function heroV2CellSize(id:ChampionId):number{return heroDetailAtlas(id)?(manifests.get(id)?.cellSize??64)*DETAIL_DENSITY:heroV2NativeCell(manifests.get(id)??{});}
export function syncHeroDetails(ids:readonly ChampionId[]):Promise<void>{
  return syncDetailAtlases(ids.flatMap<DetailSpec>(id=>{
    if(id==='vi')return[{id,cell:64*DETAIL_DENSITY,columns:12,revision:'walk-1'}];
    const m=manifests.get(id);return m?[{id,cell:(m.cellSize??64)*DETAIL_DENSITY,columns:m.columns,revision:m.revision}]:[];
  }));
}
export function heroV2Ready(id:ChampionId):boolean{return atlases.has(id);}
function load(id:ChampionId,m:HeroV2Manifest):Promise<boolean>{
  if(atlases.has(id))return Promise.resolve(true);
  const old=loads.get(id);if(old)return old;
  const p=new Promise<boolean>(resolve=>{
    const im=new Image();
    const finish=(value?:DecodedAtlas)=>{if(finished){if(value)releaseAtlas(value);return;}finished=true;clearTimeout(timer);im.onload=im.onerror=null;if(value)atlases.set(id,value);resolve(!!value);};
    let finished=false;
    const timer=setTimeout(()=>finish(),15000);
    im.onload=()=>{if(im.naturalWidth!==m.columns*heroV2NativeCell(m)||im.naturalHeight!==4*heroV2NativeCell(m)){finish();return;}void decodeAtlas(im).then(finish,()=>finish());};
    im.onerror=()=>finish();im.src='/art/'+id+'-v2/atlas.png?rev='+encodeURIComponent(m.revision)+'&density='+HERO_V2_ATLAS_DENSITY;
  });
  loads.set(id,p);return p;
}
export async function loadHeroV2Art(){return (await Promise.all([...manifests].map(([id,m])=>load(id,m)))).every(Boolean);}
/** Select the exact authored frame at its native resolution. */
export function battleHeroFrame(id:ChampionId,pose:HeroPose,direction:ArtDirection,scale:number,empowered:boolean,bladeGlow:number):BattleSprite|null{
  const high=heroDetailAtlas(id),atlas=high??atlases.get(id),m=manifests.get(id);
  if(!atlas||!m)return null;
  const cell=high?(m.cellSize??64)*DETAIL_DENSITY:heroV2NativeCell(m);
  const size=heroV2SpriteSize(m,scale),col=heroV2Column(m,pose,empowered,bladeGlow);
  const turn=id==='garen'&&pose.startsWith('spin')?Number(pose.slice(-1))-1:0;
  const frame:BattleSprite={image:atlas,width:size,height:size,source:{x:col*cell,y:((ART_DIRECTIONS.indexOf(direction)+turn)%4)*cell,size:cell}};
  if(pose==='death'&&m.poses.death===undefined)frame.deathAngle=direction==='left'?-Math.PI/2:Math.PI/2;
  if(pose==='breathe'&&m.poses.breathe===undefined)frame.offsetY=-1/(m.cellSize??64);
  return frame;
}
export function drawHeroV2Sprite(id:ChampionId,color:ThemeColorDef,pose:HeroPose,direction:ArtDirection,scale:number,empowered:boolean,bladeGlow:number,detail=false):HTMLCanvasElement|null{
  const high=detail?heroDetailAtlas(id):undefined;
  const atlas=high??atlases.get(id),m=manifests.get(id);if(!atlas||!m)return null;
  // Missing special transitions fall back to the corresponding V2 idle, never legacy art.
  const cell=high?(m.cellSize??64)*DETAIL_DENSITY:heroV2NativeCell(m);
  const c=document.createElement('canvas');c.width=c.height=heroV2SpriteSize(m,scale);
  const g=c.getContext('2d',{willReadFrequently:true})!;g.imageSmoothingEnabled=true;g.imageSmoothingQuality='high';
  const size=c.width,col=heroV2Column(m,pose,empowered,bladeGlow);
  const turn=id==='garen'&&pose.startsWith('spin')?Number(pose.slice(-1))-1:0;
  const sx=col*cell,sy=((ART_DIRECTIONS.indexOf(direction)+turn)%4)*cell;
  if(pose==='death'&&m.poses.death===undefined){
    g.translate(size*.5,size*.64);g.rotate(direction==='left'?-Math.PI/2:Math.PI/2);
    g.drawImage(atlas,sx,sy,cell,cell,-size*.5,-size*.5,size,size);return c;
  }
  const y=pose==='breathe'&&m.poses.breathe===undefined?-Math.round(size/(m.cellSize??64)):0;
  g.drawImage(atlas,sx,sy,cell,cell,0,y,size,size);
  if(id==='tryndamere'&&empowered){g.globalCompositeOperation='source-atop';g.fillStyle='rgba(220,66,35,.20)';g.fillRect(0,0,size,size);}
  return c;
}
