import {decodeAtlas,type DecodedAtlas} from './decodedAtlas';
import {artUrl,loadAssetImage} from './assetLoading';
import {paintBattleSprite,type BattleSprite} from './battleSprite';
import type {HeroPose} from './heroArt';
import {ART_DIRECTIONS,viFrameColumn,type ArtDirection} from './heroArtFrames';
import {heroDetailAtlas,DETAIL_DENSITY} from './heroDetailAtlas';
import {HERO_V2_ATLAS_DENSITY} from './heroV2Manifest';
const LOGICAL_CELL=64,CELL=LOGICAL_CELL*HERO_V2_ATLAS_DENSITY;
const atlasUrl=artUrl('/art/vi-v2/atlas.png','walk-1');
let atlas:DecodedAtlas|undefined,pending:Promise<boolean>|undefined;
export function viV2Ready():boolean{return !!atlas;}
export function loadViV2Art():Promise<boolean>{
  if(atlas)return Promise.resolve(true);
  if(pending)return pending;
  pending=loadAssetImage(atlasUrl,12*CELL,4*CELL).then(async image=>{
    if(!image)return false;
    try{atlas=await decodeAtlas(image);return true;}catch{return false;}
  }).finally(()=>{pending=undefined;});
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
