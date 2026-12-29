import type {HeroPose} from './heroArt';
import type {ThemeColorDef} from './protocol';
import {ART_DIRECTIONS,viFrameColumn,type ArtDirection} from './heroArtFrames';
import {heroDetailAtlas,DETAIL_DENSITY} from './heroDetailAtlas';
import {HERO_V2_ATLAS_DENSITY} from './heroV2Manifest';
const LOGICAL_CELL=64,CELL=LOGICAL_CELL*HERO_V2_ATLAS_DENSITY;
const atlasUrl='/art/vi-v2/atlas.png?rev=walk-1&density='+HERO_V2_ATLAS_DENSITY;
let atlas:HTMLImageElement|undefined,pending:Promise<boolean>|undefined;
export function viV2Ready():boolean{return !!atlas;}
export function loadViV2Art():Promise<boolean>{
  if(atlas)return Promise.resolve(true);
  if(pending)return pending;
  pending=new Promise<boolean>(resolve=>{
    const im=new Image();
    im.onload=()=>{if(im.naturalWidth!==12*CELL||im.naturalHeight!==4*CELL){resolve(false);return;}void im.decode().then(()=>{atlas=im;resolve(true);},()=>resolve(false));};
    im.onerror=()=>resolve(false);
    im.src=atlasUrl;
  }).then(ok=>{if(!ok)pending=undefined;return ok;});
  return pending;
}
function rgb(hex:string):[number,number,number]{
  const n=parseInt(hex.replace('#',''),16);
  return [(n>>16)&255,(n>>8)&255,n&255];
}
function tintEnergy(ctx:CanvasRenderingContext2D,color:ThemeColorDef,empowered:boolean){
  const size=ctx.canvas.width;
  const image=ctx.getImageData(0,0,size,size),p=image.data;
  const tint=rgb(color.light);
  // Only cyan gauntlet seams are recolored; hair, face and bronze stay intact.
  for(let i=0;i<p.length;i+=4){
    const [r,g,b]=[p[i],p[i+1],p[i+2]];
    if(p[i+3]&&g>r+17&&b>r+19&&g>75){
      const f=empowered?.85:.48;
      p[i]=Math.round(r*(1-f)+tint[0]*f);
      p[i+1]=Math.round(g*(1-f)+tint[1]*f);
      p[i+2]=Math.round(b*(1-f)+tint[2]*f);
    }
  }
  ctx.putImageData(image,0,0);
}
export function drawViV2Sprite(color:ThemeColorDef,pose:HeroPose,direction:ArtDirection,scale:number,empowered:boolean,detail=false):HTMLCanvasElement|null{
  const high=detail?heroDetailAtlas('vi'):undefined,source=high??atlas;
  if(!source)return null;
  const cell=high?LOGICAL_CELL*DETAIL_DENSITY:CELL;
  const frame=document.createElement('canvas');frame.width=frame.height=cell;
  const f=frame.getContext('2d',{willReadFrequently:true})!;
  f.imageSmoothingEnabled=false;
  f.drawImage(source,viFrameColumn(pose)*cell,ART_DIRECTIONS.indexOf(direction)*cell,cell,cell,0,0,cell,cell);
  tintEnergy(f,color,empowered);
  const c=document.createElement('canvas');c.width=c.height=Math.round(36*scale);
  const g=c.getContext('2d',{willReadFrequently:true})!;g.imageSmoothingEnabled=true;g.imageSmoothingQuality='high';
  const size=c.width,pixel=size/LOGICAL_CELL;
  if(pose==='death'){
    g.translate(size*.50,size*.68);g.rotate(direction==='left'?-Math.PI/2:Math.PI/2);
    g.drawImage(frame,-size*.5,-size*.5,size,size);return c;
  }
  const bob=pose==='breathe'?1:0;
  const recover=pose==='recover',stagger=pose==='stagger';
  const sy=stagger?.93:recover?.97:1;
  const w=size,h=Math.round(size*sy),dy=Math.round(size-h-bob*pixel);
  g.drawImage(frame,Math.round((size-w)/2),dy,w,h);
  return c;
}
