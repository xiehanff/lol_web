/// <reference types="vite/client" />
import type {ChampionId,ThemeColorDef} from './protocol';
import type {HeroPose} from './heroArt';
import {ART_DIRECTIONS,registerHeroV2,type ArtDirection} from './heroArtVersion';
import {validHeroV2Manifest,heroV2Column,heroV2SpriteSize,type HeroV2Manifest} from './heroV2Manifest';
const DEFAULT_CELL=64;
const manifests=new Map<ChampionId,HeroV2Manifest>();
const atlases=new Map<ChampionId,HTMLImageElement>();
const loads=new Map<ChampionId,Promise<boolean>>();
for(const m of Object.values(import.meta.glob<HeroV2Manifest>('./heroV2Manifests/*.json',{eager:true,import:'default'}))){
  if(validHeroV2Manifest(m)){manifests.set(m.id,m);registerHeroV2(m.id);}
}
export function heroV2CellSize(id:ChampionId):number{return manifests.get(id)?.cellSize??DEFAULT_CELL;}
export function heroV2Ready(id:ChampionId):boolean{return atlases.has(id);}
function load(id:ChampionId,m:HeroV2Manifest):Promise<boolean>{
  if(atlases.has(id))return Promise.resolve(true);
  const old=loads.get(id);if(old)return old;
  const p=new Promise<boolean>(resolve=>{
    const im=new Image();
    const finish=(ok:boolean)=>{clearTimeout(timer);im.onload=im.onerror=null;if(ok)atlases.set(id,im);resolve(ok);};
    const timer=setTimeout(()=>finish(false),5000);
    im.onload=()=>finish(im.naturalWidth===m.columns*(m.cellSize??DEFAULT_CELL)&&im.naturalHeight===4*(m.cellSize??DEFAULT_CELL));
    im.onerror=()=>finish(false);im.src='/art/'+id+'-v2/atlas.png?rev='+encodeURIComponent(m.revision);
  });
  loads.set(id,p);return p;
}
export async function loadHeroV2Art(){await Promise.all([...manifests].map(([id,m])=>load(id,m)));}
export function drawHeroV2Sprite(id:ChampionId,color:ThemeColorDef,pose:HeroPose,direction:ArtDirection,scale:number,empowered:boolean,bladeGlow:number):HTMLCanvasElement|null{
  const atlas=atlases.get(id),m=manifests.get(id);if(!atlas||!m)return null;
  // Special transformations that have not yet received V2 art retain the real V1
  // renderer rather than silently showing an incorrect base pose.
  if(pose.startsWith('demon')&&m.poses[pose]===undefined)return null;
  const cell=m.cellSize??DEFAULT_CELL;
  const c=document.createElement('canvas');c.width=c.height=heroV2SpriteSize(m,scale);
  const g=c.getContext('2d')!;g.imageSmoothingEnabled=false;
  const size=c.width,col=heroV2Column(m,pose,empowered,bladeGlow);
  const turn=id==='garen'&&pose.startsWith('spin')?Number(pose.slice(-1))-1:0;
  const sx=col*cell,sy=((ART_DIRECTIONS.indexOf(direction)+turn)%4)*cell;
  if(pose==='death'&&m.poses.death===undefined){
    g.translate(size*.5,size*.64);g.rotate(direction==='left'?-Math.PI/2:Math.PI/2);
    g.drawImage(atlas,sx,sy,cell,cell,-size*.5,-size*.5,size,size);return c;
  }
  const y=pose==='breathe'&&m.poses.breathe===undefined?-Math.round(size/cell):0;
  g.drawImage(atlas,sx,sy,cell,cell,0,y,size,size);
  if(id==='tryndamere'&&empowered){g.globalCompositeOperation='source-atop';g.fillStyle='rgba(220,66,35,.20)';g.fillRect(0,0,size,size);}
  return c;
}
