import {IdleWarmup} from './idleWarmup';
import type { ChampionId, Team, ThemeColorDef, MinionKind } from './protocol';

import type {HeroPose} from './heroArt';
import type {ArtDirection} from './heroArtFrames';
import {drawViV2Sprite,viV2Ready} from './viV2Sprite';
import {drawHeroV2Sprite,heroV2Ready} from './heroV2Sprites';
import {heroDetailAtlas} from './heroDetailAtlas';
import {getWorldMinionSprite,drawWorldStructure} from './worldUnitArt';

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

function missingHeroSprite(color:ThemeColorDef,scale:number):HTMLCanvasElement{
  const size=Math.max(1,Math.round(36*scale)),c=document.createElement('canvas');c.width=c.height=size;
  const g=c.getContext('2d')!;g.fillStyle='#182633';g.strokeStyle=color.light;g.lineWidth=Math.max(1,size/24);
  g.beginPath();g.arc(size/2,size*.58,size*.27,0,2*Math.PI);g.fill();g.stroke();
  g.font=`bold ${Math.round(size*.30)}px sans-serif`;g.textAlign='center';g.textBaseline='middle';g.fillStyle=color.light;g.fillText('?',size/2,size*.58);
  return c;
}

type SpriteRequest={championId:ChampionId;themeColor:ThemeColorDef;frame:HeroPose;flipX:boolean;scale:number;empowered:boolean;bladeGlow:number;direction:ArtDirection};
const heroFallbacks=new Map<ChampionId,{canvas:HTMLCanvasElement;scale:number}>();
const spriteWarmup=new IdleWarmup(),pendingSprites=new Set<string>();
function spriteKeys(r:SpriteRequest){
  const ready=r.championId==='vi'?viV2Ready():heroV2Ready(r.championId),detail=!!heroDetailAtlas(r.championId)&&(r.scale>=2.5||!ready);
  const key=(kind:string)=>`c:${kind}${r.direction}:${r.championId}:${r.themeColor.hex}:${r.frame}:${r.flipX?1:0}:${r.scale}:${r.empowered?1:0}:${r.bladeGlow}`;
  return {detail,preferred:key(detail?'detail:':ready?'v2:':'missing:'),base:key(ready?'v2:':'missing:')};
}
function cached(key:string):HTMLCanvasElement|undefined{
  const high=detailCache.get(key);if(high){detailCache.delete(key);detailCache.set(key,high);return high;}return cache.get(key);
}
function makeRequest(championId:ChampionId,themeColor:ThemeColorDef,frame:HeroPose,flipX:boolean,scale:number,empowered:boolean,bladeGlow:number,direction:ArtDirection):SpriteRequest{
  return {championId,themeColor,frame,flipX,scale,empowered,bladeGlow,direction};
}
export function getChampionSprite(
  championId: ChampionId,themeColor:ThemeColorDef,frame:HeroPose,flipX:boolean,
  scale=2,empowered=false,bladeGlow=0,direction:ArtDirection=flipX?'left':'right'
):HTMLCanvasElement{
  const req=makeRequest(championId,themeColor,frame,flipX,scale,empowered,bladeGlow,direction),keys=spriteKeys(req);
  const hit=cached(keys.preferred);if(hit)return hit;
  const canvas=(championId==='vi'?drawViV2Sprite(themeColor,frame,direction,scale,empowered,keys.detail):drawHeroV2Sprite(championId,themeColor,frame,direction,scale,empowered,bladeGlow,keys.detail))??missingHeroSprite(themeColor,scale);
  if(keys.detail)rememberDetail(keys.preferred,canvas);else cache.set(keys.preferred,canvas);
  // Keep one modest idle preview per hero, not a second full-detail cache.
  if(frame==='idle'&&scale<=2&&!heroFallbacks.has(championId))heroFallbacks.set(championId,{canvas,scale});
  return canvas;
}
function queueHero(req:SpriteRequest,priority=false):void{
  const key=spriteKeys(req).preferred;if(cached(key)||pendingSprites.has(key)||pendingSprites.size>=128)return;
  pendingSprites.add(key);spriteWarmup.enqueue(()=>{try{getChampionSprite(req.championId,req.themeColor,req.frame,req.flipX,req.scale,req.empowered,req.bladeGlow,req.direction);}finally{pendingSprites.delete(key);}},priority);
}
export function clearBattleSpriteWarmup():void{spriteWarmup.replace([]);pendingSprites.clear();}
export function warmBattleHero(id:ChampionId,color:ThemeColorDef,scale:number,direction:ArtDirection,idle:boolean):void{
  for(const pose of (idle?['idle','breathe']:['walk1','walk2','walk3','walk4','windup','attack','recover']) as HeroPose[])queueHero(makeRequest(id,color,pose,direction==='left',scale,false,0,direction));
}
/** Battle drawing must not decode/crop a newly requested full atlas synchronously.
 * Exact cached pose first, then base pose or a size-correct cached idle preview. */
export function getBattleChampionSprite(id:ChampionId,color:ThemeColorDef,pose:HeroPose,flip:boolean,scale:number,empowered:boolean,bladeGlow:number,direction:ArtDirection){
  const req=makeRequest(id,color,pose,flip,scale,empowered,bladeGlow,direction),keys=spriteKeys(req);
  const hit=cached(keys.preferred);if(hit)return {image:hit,width:hit.width,height:hit.height};
  queueHero(req,true);const base=cached(keys.base);
  const idle=base??cached(spriteKeys({...req,frame:'idle',empowered:false,bladeGlow:0}).preferred)??cached(spriteKeys({...req,frame:'idle',empowered:false,bladeGlow:0}).base);
  if(idle)return {image:idle,width:idle.width,height:idle.height};
  const fallback=heroFallbacks.get(id);if(fallback)return {image:fallback.canvas,width:fallback.canvas.width*scale/fallback.scale,height:fallback.canvas.height*scale/fallback.scale};
  // Rare late join before the lobby preview: this tiny marker performs no atlas reads.
  const markerKey=`marker:${color.hex}:${scale}`;let marker=cache.get(markerKey);if(!marker){marker=missingHeroSprite(color,scale);cache.set(markerKey,marker);}return {image:marker,width:marker.width,height:marker.height};
}

export function getTibbersSprite(team:Team,pose:HeroPose,flip:boolean,direction:ArtDirection=flip?'left':'right',density=1):HTMLCanvasElement{
  const ready=heroV2Ready('annie'),detail=!!heroDetailAtlas('annie');
  const key=`tibbers:${detail?'detail:':ready?'v2:':'missing:'}${direction}:${team}:${pose}:${flip}:${density}`;const hit=(detail?detailCache:cache).get(key);if(hit)return hit;
  const color:ThemeColorDef=team==='blue'?{id:'blue',name:'blue',hex:'#3b82f6',light:'#93c5fd',dark:'#1e3a8a'}:{id:'red',name:'red',hex:'#ef4444',light:'#fca5a5',dark:'#7f1d1d'};
  const bearPose=(pose==='attack'?'demonAttack':pose.startsWith('walk')?'demonW'+pose.slice(1):'demonIdle') as HeroPose;
  const canvas=drawHeroV2Sprite('annie',color,bearPose,direction,3*density,false,0,detail)??missingHeroSprite(color,3*density);if(detail)rememberDetail(key,canvas);else cache.set(key,canvas);return canvas;
}

// Keep the original drawing API; generated V2 artwork is loaded once at startup.
export function getMinionSprite(
  team: Team,kind: MinionKind,flipX: boolean,_scale = 2,
): HTMLCanvasElement {
  return getWorldMinionSprite(team,kind,flipX);
}

export function drawPixelTurret(ctx:CanvasRenderingContext2D,x:number,y:number,team:Team,alive:boolean,_time:number):void {
  drawWorldStructure(ctx,x,y,'turret',team,alive);
}
export function drawPixelNexus(ctx:CanvasRenderingContext2D,x:number,y:number,team:Team,alive:boolean,invulnerable:boolean,_time:number):void {
  drawWorldStructure(ctx,x,y,'nexus',team,alive,invulnerable);
}

export function drawPixelInhibitor(ctx:CanvasRenderingContext2D,x:number,y:number,team:Team,alive:boolean,invulnerable:boolean,_time:number):void {
  drawWorldStructure(ctx,x,y,'inhibitor',team,alive,invulnerable);
}
