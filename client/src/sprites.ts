import type { ChampionId, Team, ThemeColorDef, MinionKind } from './protocol';

import type {HeroPose} from './heroArt';
import type {ArtDirection} from './heroArtFrames';
import {drawViV2Sprite,viV2Ready} from './viV2Sprite';
import {drawHeroV2Sprite,heroV2Ready} from './heroV2Sprites';
import {heroDetailAtlas} from './heroDetailAtlas';

const MINION_MELEE: string[] = [
  '................',
  '.....OOOOOO.....',
  '....OTTTTTTO....',
  '...OTTLTTTTTO...',
  '...OTEEETTTTO...',
  '...OOTTTTTTOO...',
  '....OOGGGGOO....',
  '...OTGGGGGGOO...',
  '..OTDGGGGGCTCO..',
  '..OODGGGGGCTCO..',
  '....OGGGGGCOOO..',
  '....OGG.GGO.....',
  '....ODD.DDO.....',
  '....OOO.OOO.....',
  '................',
  '................',
];

const MINION_CASTER: string[] = [
  '................',
  '......OOOO......',
  '.....OTLLTO.....',
  '....OTTTTTTO....',
  '....OODDDDOO....',
  '....OTEEETTO....',
  '.....OTTTTO..OO.',
  '....OTTTTTTOOYO.',
  '...OTTTTLTTTOYO.',
  '...OODTTTTDDOGO.',
  '....OTTTTTTO.GO.',
  '....OTTDTTTO.GO.',
  '.....OO..OO..OO.',
  '................',
  '................',
  '................',
];

const MINION_CANNON: string[] = [
  '................',
  '................',
  '....OOOO........',
  '...OTTLLO.......',
  '..OTTTTTTO......',
  '..OTEEETTO......',
  '...OOOTOO.......',
  '..OGGGGGGGOOOOO.',
  '.OGCTTTTTCCCCCYO',
  '.OGCTTTTTCOOOOO.',
  '.OODGGGGGGGOO...',
  '...OGGGGGGGO....',
  '..OGCOOOOCGO....',
  '..OGCO..OCGO....',
  '...OO....OO.....',
  '................',
];

const BASE_PALETTE: Record<string, string> = {
  O: '#0f172a',
  S: '#f5cfa8',
  s: '#cf986e',
  H: '#1e293b',
  W: '#f8fafc',
  G: '#64748b',
  g: '#334155',
  C: '#cbd5e1',
  E: '#ffffff',
  B: '#6d442d',
  K: '#e11d48',
  Y: '#fbbf24',
};

const cache = new Map<string, HTMLCanvasElement>();
// Bound only detailed raster variants; standard sprites retain their existing cache.
const detailCache=new Map<string,HTMLCanvasElement>();
let detailBytes=0;
const DETAIL_CACHE_BYTES=48*1024*1024;
function rememberDetail(key:string,canvas:HTMLCanvasElement){
  detailCache.set(key,canvas);detailBytes+=canvas.width*canvas.height*4;
  while(detailBytes>DETAIL_CACHE_BYTES&&detailCache.size>1){
    const oldest=detailCache.keys().next().value!;const value=detailCache.get(oldest)!;
    detailBytes-=value.width*value.height*4;detailCache.delete(oldest);
  }
}

function renderMatrix(
  matrix: string[],
  palette: Record<string, string>,
  scale: number,
  flipX: boolean
): HTMLCanvasElement {
  const h = matrix.length;
  const w = matrix[0].length;
  const c = document.createElement('canvas');
  c.width = w * scale;
  c.height = h * scale;
  const ctx = c.getContext('2d')!;
  ctx.imageSmoothingEnabled = false;

  for (let y = 0; y < h; y++) {
    const row = matrix[y];
    for (let x = 0; x < w; x++) {
      const ch = row[x];
      if (ch === '.') continue;
      const color = palette[ch];
      if (!color) continue;
      ctx.fillStyle = color;
      const drawX = flipX ? (w - 1 - x) * scale : x * scale;
      ctx.fillRect(drawX, y * scale, scale, scale);
    }
  }
  return c;
}

/** A temporary missing texture marker, not a second character art implementation. */
function missingHeroSprite(color:ThemeColorDef,scale:number):HTMLCanvasElement{
  const size=Math.max(1,Math.round(36*scale)),c=document.createElement('canvas');c.width=c.height=size;
  const g=c.getContext('2d')!;g.fillStyle='#182633';g.strokeStyle=color.light;g.lineWidth=Math.max(1,size/24);
  g.beginPath();g.arc(size/2,size*.58,size*.27,0,2*Math.PI);g.fill();g.stroke();
  g.font=`bold ${Math.round(size*.30)}px sans-serif`;g.textAlign='center';g.textBaseline='middle';g.fillStyle=color.light;g.fillText('?',size/2,size*.58);
  return c;
}

export function getChampionSprite(
  championId: ChampionId,
  themeColor: ThemeColorDef,
  frame: HeroPose,
  flipX: boolean,
  scale = 2,empowered=false,bladeGlow=0,direction:ArtDirection=flipX?'left':'right'
): HTMLCanvasElement {
  const ready=championId==='vi'?viV2Ready():heroV2Ready(championId);
  const detail=!!heroDetailAtlas(championId)&&(scale>=2.5||!ready);
  const key = `c:${detail?'detail:':ready?'v2:':'missing:'}${direction}:${championId}:${themeColor.hex}:${frame}:${flipX ? 1 : 0}:${scale}:${empowered?1:0}:${bladeGlow}`;
  const hit = (detail?detailCache:cache).get(key);
  if (hit){if(detail){detailCache.delete(key);detailCache.set(key,hit);}return hit;}

  const canvas = (championId==='vi'?drawViV2Sprite(themeColor,frame,direction,scale,empowered,detail):drawHeroV2Sprite(championId,themeColor,frame,direction,scale,empowered,bladeGlow,detail))??missingHeroSprite(themeColor,scale);
  if(detail)rememberDetail(key,canvas);else cache.set(key, canvas);
  return canvas;
}

export function getTibbersSprite(team:Team,pose:HeroPose,flip:boolean,direction:ArtDirection=flip?'left':'right',density=1):HTMLCanvasElement{
  const ready=heroV2Ready('annie'),detail=!!heroDetailAtlas('annie');
  const key=`tibbers:${detail?'detail:':ready?'v2:':'missing:'}${direction}:${team}:${pose}:${flip}:${density}`;const hit=(detail?detailCache:cache).get(key);if(hit)return hit;
  const color:ThemeColorDef=team==='blue'?{id:'blue',name:'blue',hex:'#3b82f6',light:'#93c5fd',dark:'#1e3a8a'}:{id:'red',name:'red',hex:'#ef4444',light:'#fca5a5',dark:'#7f1d1d'};
  const bearPose=(pose==='attack'?'demonAttack':pose.startsWith('walk')?'demonW'+pose.slice(1):'demonIdle') as HeroPose;
  const canvas=drawHeroV2Sprite('annie',color,bearPose,direction,3*density,false,0,detail)??missingHeroSprite(color,3*density);if(detail)rememberDetail(key,canvas);else cache.set(key,canvas);return canvas;
}

export function getMinionSprite(
  team: Team,
  kind: MinionKind,
  flipX: boolean,
  scale = 2
): HTMLCanvasElement {
  const key = `m:${team}:${kind}:${flipX ? 1 : 0}:${scale}`;
  const hit = cache.get(key);
  if (hit) return hit;

  const palette: Record<string, string> =
    team === 'blue'
      ? {
          ...BASE_PALETTE,
          T: '#3b82f6',
          L: '#93c5fd',
          D: '#1e3a8a',
          E: '#e0f2fe',
          Y: '#38bdf8',
        }
      : {
          ...BASE_PALETTE,
          T: '#ef4444',
          L: '#fca5a5',
          D: '#7f1d1d',
          E: '#fee2e2',
          Y: '#fb923c',
        };
  const matrix = kind === 'melee' ? MINION_MELEE : kind==='cannon'?MINION_CANNON:MINION_CASTER;
  const canvas = renderMatrix(matrix, palette, scale, flipX);
  cache.set(key, canvas);
  return canvas;
}

function pixelFacet(ctx:CanvasRenderingContext2D, pts:number[][], color:string):void {
  ctx.fillStyle=color;
  const lo=Math.floor(Math.min(...pts.map(p=>p[1]))),hi=Math.ceil(Math.max(...pts.map(p=>p[1])));
  for(let y=lo;y<hi;y+=2){
    const cuts:number[]=[];
    for(let i=0;i<pts.length;i++){
      const a=pts[i],b=pts[(i+1)%pts.length];
      if((a[1]<=y+1&&b[1]>y+1)||(b[1]<=y+1&&a[1]>y+1))cuts.push(a[0]+(y+1-a[1])*(b[0]-a[0])/(b[1]-a[1]));
    }
    cuts.sort((a,b)=>a-b);
    for(let i=0;i+1<cuts.length;i+=2)ctx.fillRect(Math.round(cuts[i]),y,Math.max(0,Math.round(cuts[i+1]-cuts[i])),2);
  }
}
function stoneBase(ctx:CanvasRenderingContext2D,r:number):void {
  pixelFacet(ctx,[[-r,-8],[-r*.55,-r*.45],[r*.55,-r*.45],[r,-8],[r,r*.38],[r*.55,r*.62],[-r*.55,r*.62],[-r,r*.38]],'#172737');
  pixelFacet(ctx,[[-r+3,-6],[-r*.55,-r*.4],[r*.55,-r*.4],[r-3,-6],[r-3,r*.31],[r*.55,r*.50],[-r*.55,r*.50],[-r+3,r*.31]],'#536c7b');
  pixelFacet(ctx,[[-r+3,-6],[-r*.55,-r*.4],[r*.55,-r*.4],[r-3,-6],[r*.55,7],[-r*.55,7]],'#a0b4bb');
  pixelFacet(ctx,[[-r*.55,8],[r*.55,8],[r*.55,r*.42],[-r*.55,r*.42]],'#405766');
  ctx.fillStyle='#cbdcdd';ctx.fillRect(-r*.52,-r*.36,r*.65,3);
}
function iceCrystal(ctx:CanvasRenderingContext2D,y:number,r:number,team:Team):void {
  const main=team==='blue'?'#438bbb':'#bb565f',light=team==='blue'?'#a3e4f4':'#ffc4b8',dark=team==='blue'?'#28536f':'#763d4d';
  pixelFacet(ctx,[[0,y-r-3],[r*.72+3,y-5],[r*.58+3,y+r*.64],[0,y+r+3],[-r*.58-3,y+r*.64],[-r*.72-3,y-5]],'#142437');
  pixelFacet(ctx,[[0,y-r],[r*.72,y-5],[r*.58,y+r*.64],[0,y+r],[-r*.58,y+r*.64],[-r*.72,y-5]],main);
  pixelFacet(ctx,[[0,y-r],[0,y+r],[-r*.58,y+r*.64],[-r*.72,y-5]],light);
  pixelFacet(ctx,[[0,y-r],[r*.72,y-5],[0,y+r]],dark);
  pixelFacet(ctx,[[0,y-r+4],[r*.24,y-3],[0,y+r*.48],[-r*.20,y-4]],'#e8fbf8');
}
export function drawPixelTurret(ctx:CanvasRenderingContext2D,x:number,y:number,team:Team,alive:boolean,time:number):void {
  ctx.save();ctx.translate(Math.round(x),Math.round(y));
  stoneBase(ctx,38);
  if(!alive){
    pixelFacet(ctx,[[-25,0],[-20,-25],[-6,-29],[5,-8],[18,-17],[30,4]],'#344859');
    ctx.restore();return;
  }
  pixelFacet(ctx,[[-24,-7],[-19,-64],[-26,-72],[-18,-80],[18,-80],[26,-72],[19,-64],[24,-7]],'#162636');
  pixelFacet(ctx,[[-20,-9],[-15,-64],[-22,-70],[-17,-76],[17,-76],[22,-70],[15,-64],[20,-9]],'#607887');
  pixelFacet(ctx,[[-20,-9],[-15,-64],[-7,-70],[-7,-8]],'#9aadb6');
  pixelFacet(ctx,[[8,-10],[8,-67],[15,-64],[20,-9]],'#385264');
  ctx.fillStyle='#1c3c51';ctx.fillRect(-6,-60,12,39);
  ctx.fillStyle=team==='blue'?'#70cadf':'#ee9a8e';ctx.fillRect(-3,-48,6,21);
  for(const yy of [-18,-36,-58]){ctx.fillStyle='#405969';ctx.fillRect(-20,yy,8,2);ctx.fillRect(13,yy+4,7,2);}
  pixelFacet(ctx,[[-24,-72],[-19,-83],[19,-83],[24,-72],[15,-66],[-15,-66]],'#b8ced3');
  iceCrystal(ctx,-91+Math.round(Math.sin(time*4)*3),14,team);
  ctx.restore();
}
export function drawPixelNexus(ctx:CanvasRenderingContext2D,x:number,y:number,team:Team,alive:boolean,invulnerable:boolean,time:number):void {
  ctx.save();ctx.translate(Math.round(x),Math.round(y));
  stoneBase(ctx,52);
  if(!alive){pixelFacet(ctx,[[-42,-9],[-30,-25],[-10,-18],[3,-31],[23,-15],[38,-9],[30,10],[-30,10]],'#394e5e');ctx.restore();return;}
  for(const dx of [-31,31]){
    pixelFacet(ctx,[[dx-10,2],[dx-13,-26],[dx-5,-37],[dx+5,-37],[dx+13,-26],[dx+10,2]],'#273c4d');
    pixelFacet(ctx,[[dx-7,0],[dx-8,-23],[dx-3,-30],[dx+3,-30],[dx+8,-23],[dx+7,0]],'#8299a5');
    ctx.fillStyle=team==='blue'?'#85d9ec':'#eeada7';ctx.fillRect(dx-2,-22,4,17);
  }
  iceCrystal(ctx,-45+Math.round(Math.sin(time*3)*4),33,team);
  if(invulnerable){
    ctx.strokeStyle='rgba(194,231,242,.6)';ctx.lineWidth=2;ctx.setLineDash([7,8]);ctx.beginPath();ctx.arc(0,-18,58,0,Math.PI*2);ctx.stroke();ctx.setLineDash([]);
  }
  ctx.restore();
}
