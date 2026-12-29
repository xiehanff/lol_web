import {decodeAtlas,type DecodedAtlas} from './decodedAtlas';
import {paintBattleSprite,type BattleSprite} from './battleSprite';
import type {HeroPose} from './heroArt';
import {ART_DIRECTIONS,viFrameColumn,type ArtDirection} from './heroArtFrames';
import {heroDetailAtlas,DETAIL_DENSITY} from './heroDetailAtlas';
import {HERO_V2_ATLAS_DENSITY} from './heroV2Manifest';
const LOGICAL_CELL=64,CELL=LOGICAL_CELL*HERO_V2_ATLAS_DENSITY;
const atlasUrl='/art/vi-v2/atlas.png?rev=walk-1&density='+HERO_V2_ATLAS_DENSITY;
let atlas:DecodedAtlas|undefined,pending:Promise<boolean>|undefined;
export function viV2Ready():boolean{return !!atlas;}
export function loadViV2Art():Promise<boolean>{
  if(atlas)return Promise.resolve(true);
  if(pending)return pending;
  pending=new Promise<boolean>(resolve=>{
    const im=new Image();
    im.onload=()=>{if(im.naturalWidth!==12*CELL||im.naturalHeight!==4*CELL){resolve(false);return;}void decodeAtlas(im).then(value=>{atlas=value;resolve(true);},()=>resolve(false));};
    im.onerror=()=>resolve(false);
    im.src=atlasUrl;
  }).then(ok=>{if(!ok)pending=undefined;return ok;});
  return pending;
}
export function battleViFrame(pose:HeroPose,direction:ArtDirection,scale:number,detail=true):BattleSprite|null{
  const high=detail?heroDetailAtlas('vi'):undefined,source=high??atlas;if(!source)return null;
  const cell=high?LOGICAL_CELL*DETAIL_DENSITY:CELL,size=Math.round(36*scale);
  const frame:BattleSprite={image:source,width:size,height:size,source:{x:viFrameColumn(pose)*cell,y:ART_DIRECTIONS.indexOf(direction)*cell,size:cell}};
  if(pose==='death'){frame.deathAngle=direction==='left'?-Math.PI/2:Math.PI/2;frame.deathAnchor=.68;}
  else {const ratio=pose==='stagger'?.93:pose==='recover'?.97:1;frame.heightRatio=ratio;frame.offsetY=1-ratio-(pose==='breathe'?1/LOGICAL_CELL:0);}
  return frame;
}
export function drawViV2Sprite(pose:HeroPose,direction:ArtDirection,scale:number,detail=false):HTMLCanvasElement|null{
  const frame=battleViFrame(pose,direction,scale,detail);if(!frame)return null;
  const c=document.createElement('canvas');c.width=c.height=frame.width;
  const g=c.getContext('2d')!;g.imageSmoothingEnabled=true;g.imageSmoothingQuality='high';
  paintBattleSprite(g,frame,0,0,c.width,c.height);return c;
}
