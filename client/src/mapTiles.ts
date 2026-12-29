import {drawAbyss,drawBridgeDeck,drawBridgeElevation,type BridgeBounds} from './bridgeDepthArt';
import {drawBridgeFloorDetails} from './bridgeFloorArt';
import type {MapConfig} from './protocol';

const SCALE=2;
// Four arch bays per reusable band. The original map detail uses half-resolution
// stone art; world coordinates and physical collision remain unchanged.
export const TILE_PX=412;
export const TILE_WORLD=TILE_PX*SCALE;
export const TILE_VARIANTS=3;
type Bounds={x:number;y:number;width:number;height:number};
export type MapTile={index:number;x:number;width:number};
export type TerrainSprite={key:string;kind:'deck'|'abyss'|'mark'|'rail';x:number;y:number;width:number;height:number;source?:HTMLCanvasElement|ImageBitmap;sourceWidth?:number;bridgeTop?:number;bridgeBottom?:number};
/** Enumerate only intersecting bands, regardless of world length. */
export function visibleMapTiles(left:number,right:number,viewLeft:number,viewRight:number):MapTile[]{
  const first=Math.max(0,Math.floor((viewLeft-left)/TILE_WORLD)),last=Math.min(Math.ceil((right-left)/TILE_WORLD)-1,Math.ceil((viewRight-left)/TILE_WORLD)-1);
  if(viewRight<=left||viewLeft>=right||viewRight<=viewLeft)return[];
  const tiles:MapTile[]=[];
  for(let i=first;i<=last;i++){const x=left+i*TILE_WORLD;tiles.push({index:i%TILE_VARIANTS,x,width:Math.min(TILE_WORLD,right-x)});}
  return tiles;
}
function canvas(w:number,h:number){const c=document.createElement('canvas');c.width=w;c.height=h;return c;}
function paintRects(ctx:CanvasRenderingContext2D){return (x:number,y:number,w:number,h:number,color:string)=>{ctx.fillStyle=color;ctx.fillRect(Math.round(x),Math.round(y),Math.round(w),Math.round(h));};}
function diamond(rect:ReturnType<typeof paintRects>,x:number,y:number,r:number,color:string){
  r=Math.round(r);for(let dy=-r;dy<=r;dy++){const half=r-Math.abs(dy);rect(x-half,y+dy,half*2+1,1,color);}
}
function makeBand(map:MapConfig,variant:number,deck=true):HTMLCanvasElement{
  const h=Math.ceil(map.worldH/SCALE),c=canvas(TILE_PX,h),ctx=c.getContext('2d')!,rect=paintRects(ctx);
  const top=map.bridgeTop/SCALE,bottom=map.bridgeBottom/SCALE;
  const b:BridgeBounds={left:0,right:TILE_PX,top,bottom,worldW:TILE_PX,worldH:h};
  drawAbyss(rect,b,variant);
  if(!deck)return c;
  ctx.save();ctx.beginPath();ctx.rect(0,top,TILE_PX,bottom-top);ctx.clip();
  drawBridgeDeck(ctx,rect,b,variant);drawBridgeFloorDetails(rect,{left:0,right:TILE_PX,top,bottom,tileW:62,tileH:35},variant);
  for(let x=25;x<TILE_PX;x+=95){const y=(top+bottom)/2;rect(x,y-3,12,2,'#657c86');rect(x+5,y-7,2,11,'#657c86');rect(x+3,y-2,5,2,'#9caaac');}
  ctx.restore();drawBridgeElevation(rect,b,false,variant);return c;
}
type Landmark={canvas:HTMLCanvasElement;x:number;y:number;width:number;height:number};
function landmark(x:number,y:number,w:number,h:number,draw:(rect:ReturnType<typeof paintRects>,cx:number,cy:number)=>void):Landmark{
  const c=canvas(Math.ceil(w/SCALE),Math.ceil(h/SCALE)),r=paintRects(c.getContext('2d')!);draw(r,c.width/2,c.height/2);
  return {canvas:c,x:x-w/2,y:y-h/2,width:w,height:h};
}
function landmarks(map:MapConfig):(()=>Landmark)[]{
  const d=diamond;const jobs:(()=>Landmark)[]=[];
  jobs.push(()=>landmark(map.worldW/2,(map.bridgeTop+map.bridgeBottom)/2,200,200,(r,x,y)=>{
    for(const [radius,color] of [[48,'#2d4357'],[43,'#627b8a'],[39,'#354f61'],[24,'#526c78'],[19,'#283d50']] as const)d(r,x,y,radius,color);
    r(x-2,y-26,4,52,'#99b7bd');r(x-26,y-2,52,4,'#99b7bd');d(r,x,y,7,'#d6e3e2');
  }));
  for(const st of map.structures)jobs.push(()=>{const rad=st.radius/SCALE+9;return landmark(st.x,st.y,(rad+4)*4,(rad+4)*4,(r,x,y)=>{
    d(r,x,y,rad+2,'#263849');d(r,x,y,rad,'#5a7280');d(r,x,y,rad-3,'#3b5160');
    for(let j=0;j<4;j++){const a=j*Math.PI/2;d(r,x+Math.cos(a)*rad*.72,y+Math.sin(a)*rad*.72,3,st.team==='blue'?'#759fbe':'#a07882');}
  });});
  for(const [f,blue] of [[map.blueFountain,true],[map.redFountain,false]] as const)jobs.push(()=>landmark((f.x1+f.x2)/2,(f.y1+f.y2)/2,f.x2-f.x1,f.y2-f.y1,(r,x,y)=>{
    const w=x*2,h=y*2;r(0,0,w,h,blue?'#294e62':'#624650');r(2,2,w-4,h-4,blue?'#3a6273':'#72535d');r(5,5,w-10,h-10,'#344e60');
    d(r,x,y,Math.min(w,h)*.4,blue?'#487e95':'#935e68');d(r,x,y,Math.min(w,h)*.34,'#293d50');
    for(let i=0;i<8;i++){const a=i*Math.PI/4;d(r,x+Math.cos(a)*32,y+Math.sin(a)*32,4,blue?'#a0deee':'#eab0ac');}
    d(r,x,y,12,blue?'#66c6e0':'#e09b9a');d(r,x,y,6,'#e0f1f0');r(0,0,w,1,blue?'#8db8ce':'#c8969c');r(0,h-1,w,1,blue?'#8db8ce':'#c8969c');
  }));
  for(const relic of map.relics)jobs.push(()=>landmark(relic.x,relic.y,76,76,(r,x,y)=>{d(r,x,y,18,'#24394a');d(r,x,y,15,'#6f8e94');d(r,x,y,12,'#345663');d(r,x,y,5,'#72b7b3');}));
  return jobs;
}
export class MapTiles {
  private bands:(HTMLCanvasElement|ImageBitmap)[]=[];
  private abyss?:HTMLCanvasElement|ImageBitmap;
  private generation=0;
  private marks:Landmark[]=[];
  prepare(map:MapConfig):(()=>void)[]{
    this.dispose();const generation=this.generation;
    const make=(index:number,deck:boolean)=>()=>{
      const band=makeBand(map,index,deck);const set=(source:HTMLCanvasElement|ImageBitmap)=>{if(deck)this.bands[index]=source;else this.abyss=source;};set(band);
      if(typeof createImageBitmap==='function')void createImageBitmap(band).then(bitmap=>{
        if(generation!==this.generation){bitmap.close();return;}set(bitmap);
      },()=>{});
    };
    return [make(0,true),make(0,false),...Array.from({length:TILE_VARIANTS-1},(_,i)=>make(i+1,true)),...landmarks(map).map(make=>()=>{this.marks.push(make());})];
  }
  dispose():void{
    this.generation++;for(const band of [...this.bands,this.abyss])if(band&&'close' in band)band.close();
    this.bands=[];this.marks=[];this.abyss=undefined;
  }
  visibleSprites(map:MapConfig,view:Bounds):TerrainSprite[]{
    const left=view.x,right=view.x+view.width,top=view.y,bottom=view.y+view.height;
    const result:TerrainSprite[]=[];
    const add=(tile:MapTile,deck:boolean)=>{
      const source=deck?this.bands[tile.index]??this.bands[0]:this.abyss;
      result.push({key:'tile:'+tile.x,kind:deck?'deck':'abyss',x:tile.x,y:0,width:tile.width,height:map.worldH,source,sourceWidth:tile.width/SCALE,bridgeTop:map.bridgeTop,bridgeBottom:map.bridgeBottom});
    };
    for(const tile of visibleMapTiles(0,map.bridgeLeft,left,right))add(tile,false);
    for(const tile of visibleMapTiles(map.bridgeRight,map.worldW,left,right))add(tile,false);
    for(const tile of visibleMapTiles(map.bridgeLeft,map.bridgeRight,left,right))add(tile,true);
    for(const [i,m] of this.marks.entries())if(m.x+m.width>left&&m.x<right&&m.y+m.height>top&&m.y<bottom)
      result.push({key:'mark:'+i,kind:'mark',x:m.x,y:m.y,width:m.width,height:m.height,source:m.canvas});
    for(const x of [map.bridgeLeft,map.bridgeRight])if(x>=left-10&&x<=right+10)
      result.push({key:'rail:'+x,kind:'rail',x:x-3,y:map.bridgeTop,width:6,height:map.bridgeBottom-map.bridgeTop});
    return result;
  }
  draw(ctx:CanvasRenderingContext2D,map:MapConfig,view:Bounds):void{
    const left=Math.max(0,view.x),right=Math.min(map.worldW,view.x+view.width),top=Math.max(0,view.y),bottom=Math.min(map.worldH,view.y+view.height);
    ctx.save();
    // Canvas is opaque. Paint only the uncovered margins before the opaque
    // terrain bands; avoid Phaser clearing and filling the entire 4K buffer.
    ctx.fillStyle='#071222';
    if(right<=left||bottom<=top){ctx.fillRect(view.x,view.y,view.width,view.height);ctx.restore();return;}
    if(view.y<top)ctx.fillRect(view.x,view.y,view.width,top-view.y);
    if(view.y+view.height>bottom)ctx.fillRect(view.x,bottom,view.width,view.y+view.height-bottom);
    if(view.x<left)ctx.fillRect(view.x,top,left-view.x,bottom-top);
    if(view.x+view.width>right)ctx.fillRect(right,top,view.x+view.width-right,bottom-top);
    const paintBand=(source:HTMLCanvasElement|ImageBitmap|undefined,tile:MapTile)=>{
      const x=Math.max(tile.x,left),end=Math.min(right,tile.x+tile.width);
      if(end<=x)return;
      if(source){const sy=top/map.worldH*source.height,sh=(bottom-top)/map.worldH*source.height;
        ctx.drawImage(source,(x-tile.x)/SCALE,sy,(end-x)/SCALE,sh,x,top,end-x,bottom-top);}
      else {ctx.fillStyle='#101d31';ctx.fillRect(x,top,end-x,bottom-top);}
    };
    // The bridge band already contains the chasm: don't repaint it underneath
    // every tile. Only the two actual horizontal margins use the abyss band.
    for(const tile of visibleMapTiles(0,map.bridgeLeft,left,right))paintBand(this.abyss,tile);
    for(const tile of visibleMapTiles(map.bridgeRight,map.worldW,left,right))paintBand(this.abyss,tile);
    for(const tile of visibleMapTiles(map.bridgeLeft,map.bridgeRight,left,right)){
      const band=this.bands[tile.index]??this.bands[0];paintBand(band,tile);
      if(!band){ctx.fillStyle='#405463';ctx.fillRect(Math.max(tile.x,left),map.bridgeTop,Math.min(tile.x+tile.width,right)-Math.max(tile.x,left),map.bridgeBottom-map.bridgeTop);}
    }
    for(const m of this.marks)if(m.x+m.width>left&&m.x<right&&m.y+m.height>top&&m.y<bottom)ctx.drawImage(m.canvas,m.x,m.y,m.width,m.height);
    for(const x of [map.bridgeLeft,map.bridgeRight])if(x>=left-10&&x<=right+10){ctx.fillStyle='#3a5262';ctx.fillRect(x-3,map.bridgeTop,6,map.bridgeBottom-map.bridgeTop);ctx.fillStyle='#7d9aa4';ctx.fillRect(x,map.bridgeTop,2,map.bridgeBottom-map.bridgeTop);}
    ctx.restore();
  }
}
