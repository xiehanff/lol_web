import {decodeAtlas,releaseAtlas,type DecodedAtlas} from './decodedAtlas';
import type {MinionKind,Team} from './protocol';

const ROOT='/art/world-units-v2';
const MINION_CELL=128,STRUCTURE_CELL=256;
type WorldMinionKind=MinionKind|'super';
const MINION_KINDS:WorldMinionKind[]=['melee','caster','cannon','super'];
let minionAtlas:DecodedAtlas|undefined;
let structureAtlas:DecodedAtlas|undefined;
let inhibitorAtlas:DecodedAtlas|undefined;
let loadPromise:Promise<boolean>|undefined;
const minionFrames=new Map<string,HTMLCanvasElement>();

function loadAtlas(url:string,cell:number):Promise<DecodedAtlas|undefined>{
  return new Promise(resolve=>{
    const image=new Image();
    let settled=false;
    const finish=(value:DecodedAtlas|undefined)=>{
      if(settled){if(value)releaseAtlas(value);return;}
      settled=true;clearTimeout(timer);image.onload=image.onerror=null;resolve(value);
    };
    const timer=setTimeout(()=>finish(undefined),10000);
    image.onload=()=>{
      if(image.naturalWidth!==cell*3||image.naturalHeight!==cell*2){finish(undefined);return;}
      void decodeAtlas(image).then(finish,()=>finish(undefined));
    };
    image.onerror=()=>finish(undefined);
    image.src=url;
  });
}

function makeMinion(team:Team,kind:WorldMinionKind,flip:boolean):HTMLCanvasElement{
  const canvas=document.createElement('canvas');
  canvas.width=canvas.height=MINION_CELL;
  const ctx=canvas.getContext('2d')!;
  const atlas=kind==='super'?inhibitorAtlas:minionAtlas;
  if(atlas){
    if(flip){ctx.translate(MINION_CELL,0);ctx.scale(-1,1);}
    const col=kind==='super'?0:MINION_KINDS.indexOf(kind),row=team==='blue'?0:1;
    const cell=kind==='super'?STRUCTURE_CELL:MINION_CELL;
    ctx.drawImage(atlas,col*cell,row*cell,cell,cell,0,0,MINION_CELL,MINION_CELL);
  }else{
    // Asset failure marker only; never silently fall back to old procedural artwork.
    ctx.fillStyle=team==='blue'?'#438bce':'#c34c59';
    ctx.beginPath();ctx.arc(64,69,29,0,Math.PI*2);ctx.fill();
    ctx.font='bold 32px sans-serif';ctx.textAlign='center';ctx.fillStyle='#fff';
    ctx.fillText('?',64,79);
  }
  return canvas;
}

const frameKey=(team:Team,kind:WorldMinionKind,flip:boolean)=>team+':'+kind+':'+Number(flip);

/** Pre-decode and prepare the sixteen fixed minion canvases before battle. */
export function loadWorldUnitArt():Promise<boolean>{
  return loadPromise??=Promise.all([
    loadAtlas(ROOT+'/minions.webp?v=1',MINION_CELL),
    loadAtlas(ROOT+'/structures.webp?v=1',STRUCTURE_CELL),
    loadAtlas(ROOT+'/inhibitors-super.webp?v=1',STRUCTURE_CELL),
  ]).then(([minions,structures,inhibitors])=>{
    minionAtlas=minions;structureAtlas=structures;inhibitorAtlas=inhibitors;minionFrames.clear();
    for(const team of ['blue','red'] as const)for(const kind of MINION_KINDS)for(const flip of [false,true]){
      minionFrames.set(frameKey(team,kind,flip),makeMinion(team,kind,flip));
    }
    return !!minions&&!!structures&&!!inhibitors;
  });
}

export function getWorldMinionSprite(team:Team,kind:WorldMinionKind,flip:boolean):HTMLCanvasElement{
  const key=frameKey(team,kind,flip),cached=minionFrames.get(key);
  if(cached)return cached;
  const canvas=makeMinion(team,kind,flip);
  minionFrames.set(key,canvas);return canvas;
}

export function getWorldSuperMinionSprite(team:Team,flip:boolean){
  return getWorldMinionSprite(team,'super',flip);
}

type StructureKind='turret'|'nexus'|'inhibitor';

export function getWorldStructureFrame(kind:StructureKind,team:Team,alive:boolean){
  if(kind==='inhibitor')return {col:alive?1:2,row:team==='blue'?0:1,size:104,foot:24};
  const col=alive?(kind==='turret'?0:1):2;
  // Ruin cells are neutral: top is the tower, bottom is the larger nexus.
  // Both teams share the neutral wreck for turrets; the red ruin contains red
  // crystal fragments, so blue nexus uses the larger neutral stone wreck.
  const row=alive?(team==='blue'?0:1):(kind==='nexus'&&team==='red'?1:0);
  // Existing world proportions remain independent from atlas raster dimensions.
  const size=!alive&&kind==='nexus'&&team==='blue'?192:144,foot=kind==='turret'?24:30;
  return {col,row,size,foot};
}

export function drawWorldStructure(ctx:CanvasRenderingContext2D,x:number,y:number,kind:StructureKind,team:Team,alive:boolean,invulnerable=false){
  const {col,row,size,foot}=getWorldStructureFrame(kind,team,alive);
  ctx.save();
  ctx.imageSmoothingEnabled=true;ctx.imageSmoothingQuality='high';
  const atlas=kind==='inhibitor'?inhibitorAtlas:structureAtlas;
  if(atlas){
    ctx.drawImage(atlas,col*STRUCTURE_CELL,row*STRUCTURE_CELL,STRUCTURE_CELL,STRUCTURE_CELL,Math.round(x-size/2),Math.round(y+foot-size),size,size);
  }else{
    ctx.fillStyle='#263344';ctx.fillRect(x-18,y-45,36,50);
    ctx.fillStyle=alive?(team==='blue'?'#6bc6ee':'#e47672'):'#728192';
    ctx.font='bold 28px sans-serif';ctx.textAlign='center';ctx.fillText('?',x,y-15);
  }
  if(alive&&invulnerable){
    ctx.strokeStyle='rgba(194,231,242,.60)';ctx.lineWidth=2;ctx.setLineDash([7,8]);
    ctx.beginPath();ctx.arc(x,y-18,kind==='inhibitor'?42:58,0,Math.PI*2);ctx.stroke();ctx.setLineDash([]);
  }
  ctx.restore();
}
