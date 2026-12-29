import type {MapConfig} from './protocol';
import {rectInView,type WorldViewport} from './worldViewport';

type Bush=MapConfig['bushes'][number];
const PIXEL_SCALE=2;
const WIND=[-1,0,1,0] as const;

function seededRandom(id:string){
  let seed=2166136261;
  for(let i=0;i<id.length;i++)seed=Math.imul(seed^id.charCodeAt(i),16777619);
  return ()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};
}

export function bushOpacity(b:Bush,x:number,y:number):number{
  const inside=x>=b.x&&x<=b.x+b.w&&y>=b.y&&y<=b.y+b.h;
  return inside?0.42:0.92;
}

/** Stepped edge runs form an organic outline, always inset from the authoritative
 * rectangle. Broad lobes remain visible at world resolution with no extra hit area. */
export function bushFoliageRuns(w:number,h:number,id:string){
  const random=seededRandom(id+'/outline');
  const phase=random()*Math.PI*2,phase2=random()*Math.PI*2;
  const depth=(p:number,a:number,b:number,max:number)=>Math.min(max,Math.round(
    5.5+4.8*Math.sin(p*.082+a)+3.2*Math.sin(p*.24+b)+1.2*Math.cos(p*.64+a),
  ));
  const top=Array.from({length:w},(_,x)=>Math.max(1,depth(x,phase,phase2,Math.floor(h/4))));
  const bottom=Array.from({length:w},(_,x)=>Math.max(1,depth(x,phase2,phase,Math.floor(h/4))));
  const runs:{x:number;y:number;width:number}[]=[];
  for(let y=1;y<h-1;y++){
    const corner=Math.max(0,6-Math.min(y,h-y-1));
    const l=Math.min(Math.floor(w/4),corner+Math.max(1,depth(y,phase,phase2,13)));
    const r=Math.max(l,w-Math.min(Math.floor(w/4),corner+Math.max(1,depth(y,phase2,phase,13))));
    let start=-1;
    for(let x=l;x<=r;x++){
      const inside=x<r&&y>=top[x]&&y<h-bottom[x];
      if(inside&&start===-1)start=x;
      if(!inside&&start!==-1){runs.push({x:start,y,width:x-start});start=-1;}
    }
  }
  return runs;
}

interface Blade {
  x:number;y:number;height:number;width:number;bend:number;
  body:string;shade:string;edge:string;frost:boolean;
}
const FOLIAGE=[
  ['#23504e','#153a3c','#46766c'],
  ['#416a5a','#263f40','#779589'],
  ['#2d6158','#204543','#4d8c79'],
  ['#547962','#32514b','#94ad96'],
  ['#326159','#224649','#669582'],
] as const;

function paintBlade(ctx:CanvasRenderingContext2D,blade:Blade,wind:number){
  // Rasterize a tapered, bent leaf from base to tip using integer pixels.
  for(let row=0;row<blade.height;row++){
    const t=row/Math.max(1,blade.height-1), y=blade.y-row;
    const center=Math.round(blade.x+(blade.bend+wind)*t*t);
    const width=Math.max(1,Math.round(blade.width*(1-t*.85)));
    const left=center-Math.floor(width/2);
    ctx.fillStyle=blade.body;ctx.fillRect(left,y,width,1);
    if(width>=3){
      ctx.fillStyle=blade.shade;ctx.fillRect(left+width-1,y,1,1);
      ctx.fillStyle=blade.edge;ctx.fillRect(left,y,1,1);
    }else if(blade.frost&&t>.75){
      ctx.fillStyle=t>.9?'#c2d8cc':blade.edge;ctx.fillRect(left,y,1,1);
    }
  }
}

function buildTexture(b:Bush,wind:number):HTMLCanvasElement{
  const canvas=document.createElement('canvas');
  canvas.width=Math.max(1,Math.ceil(b.w/PIXEL_SCALE));
  canvas.height=Math.max(1,Math.ceil(b.h/PIXEL_SCALE));
  const ctx=canvas.getContext('2d',{willReadFrequently:true})!;
  const w=canvas.width,h=canvas.height,rand=seededRandom(b.id);
  const integer=(lo:number,hi:number)=>lo+Math.floor(rand()*(hi-lo+1));
  const rect=(x:number,y:number,ww:number,hh:number,color:string)=>{
    ctx.fillStyle=color;ctx.fillRect(x,y,ww,hh);
  };
  // An understated rectangular ground tint preserves the exact concealment footprint;
  // the dense soil bed uses the irregular silhouette while edge leaf tips stay unclipped
  // and sway naturally inside the authoritative rectangle.
  const runs=bushFoliageRuns(w,h,b.id);
  const inside=new Uint8Array(w*h);
  rect(0,0,w,h,'rgba(36,85,80,0.18)');
  ctx.save();ctx.beginPath();
  for(const run of runs){
    ctx.rect(run.x,run.y,run.width,1);
    inside.fill(1,run.y*w+run.x,run.y*w+run.x+run.width);
  }
  ctx.clip();
  rect(0,0,w,h,'#193b3c');
  // Sculpt broad irregular vegetation mounds, with a dark foot and lighter
  // upper-left canopy. Dense foliage should read as a bed of tall plants,
  // not a tiled square texture. All mounds are clipped to the organic bed.
  const soil=['#264c46','#2b514c','#355a4f','#3c6155','#234542'];
  for(let i=0;i<w*h/175;i++){
    const x=integer(4,w-4),y=integer(4,h-4),rx=integer(5,12),ry=integer(3,8);
    const col=soil[integer(0,soil.length-1)];
    for(let dy=-ry;dy<=ry;dy++){
      const half=Math.max(1,Math.round(rx*Math.sqrt(Math.max(0,1-(dy/ry)**2))));
      rect(x-half,y+dy,half*2+1,1,dy<ry*.7?col:'#173638');
      if(dy<0&&half>3)rect(x-half+2,y+dy,Math.max(1,half-1),1,'#476e60');
    }
  }
  ctx.restore();
  // Distinct tufts rooted inside the organic silhouette; wind-swaying leaf tips
  // remain naturally tapered while still clamped inside the concealment bounds.
  const tufts:{x:number;y:number;blades:Blade[]}[]=[];
  const rooted=(x:number,y:number)=>x>=2&&x<w-2&&y>=2&&y<h-2&&inside[y*w+x]===1;
  for(let row=6;row<h+8;row+=9){
    const shift=integer(-3,3);
    for(let col=-2;col<w+5;col+=9){
      const x=col+shift+integer(-3,3),y=row+integer(-3,3);
      const count=integer(3,5), blades:Blade[]=[];
      for(let n=0;n<count;n++){
        const [body,shade,edge]=FOLIAGE[integer(0,FOLIAGE.length-1)];
        blades.push({
          x:x+integer(-3,3),y:y+integer(-1,2),
          height:integer(7,16)+(rand()<.10?5:0),width:integer(2,5),bend:integer(-9,9),
          body,shade,edge,frost:rand()<.25,
        });
      }
      if(rooted(x,y))tufts.push({x,y,blades});
    }
  }
  tufts.sort((a,b)=>a.y-b.y);
  ctx.save();ctx.beginPath();for(const run of runs)ctx.rect(run.x,run.y,run.width,1);ctx.clip();
  for(const tuft of tufts){
    rect(tuft.x-5,tuft.y,10,3,'#183537');
    rect(tuft.x-3,tuft.y+2,7,1,'#152d30');
    for(const blade of tuft.blades)paintBlade(ctx,blade,wind);
  }
  ctx.restore();
  // Faint exact footprint trace communicates concealment beyond ragged leaves.
  const boundary='rgba(95,151,141,0.13)';
  rect(0,0,w,1,boundary);rect(0,h-1,w,1,boundary);
  rect(0,0,1,h,boundary);rect(w-1,0,1,h,boundary);
  // Materialize deferred Canvas2D drawing here during the idle job. Without
  // a readback the first gameplay drawImage can flush the full foliage batch.
  ctx.getImageData(0,0,1,1);
  return canvas;
}

/** Cache three 2x pixel textures per bush. Only one composited image is drawn
 * per bush/frame; wind shifts the leaf tips by one pixel without fuzzy paths. */
export class BushArt {
  private textures=new Map<string,Map<number,HTMLCanvasElement>>();
  prepare(map:MapConfig):(()=>void)[]{
    this.textures.clear();
    const jobs:(()=>void)[]=[];
    // Build a neutral image for every bush first, then the two wind variants.
    for(const wind of [0,-1,1])for(const bush of map.bushes){
      jobs.push(()=>{let frames=this.textures.get(bush.id);if(!frames){frames=new Map();this.textures.set(bush.id,frames);}
        frames.set(wind,buildTexture(bush,wind));});
    }
    return jobs;
  }

  nativeSprites(map:MapConfig,x:number,y:number,time:number,view:WorldViewport){
    return map.bushes.flatMap(bush=>{
      if(!rectInView(view,bush.x,bush.y,bush.w,bush.h))return [];
      const frames=this.textures.get(bush.id);
      const wind=WIND[(Math.floor(time*3+bush.x*.005)%WIND.length+WIND.length)%WIND.length];
      const image=frames?.get(wind)??frames?.get(0)??frames?.values().next().value;
      return image?[{key:bush.id,image,x:bush.x,y:bush.y,width:bush.w,height:bush.h,alpha:bushOpacity(bush,x,y)}]:[];
    });
  }
  draw(ctx:CanvasRenderingContext2D,map:MapConfig,x:number,y:number,time:number,view?:WorldViewport,missingOnly=false){
    ctx.save();
    ctx.imageSmoothingEnabled=false;
    for(const bush of map.bushes){
      if(view&&!rectInView(view,bush.x,bush.y,bush.w,bush.h))continue;
      const frames=this.textures.get(bush.id);
      const wind=WIND[(Math.floor(time*3+bush.x*.005)%WIND.length+WIND.length)%WIND.length];
      const texture=frames?.get(wind)??frames?.get(0)??frames?.values().next().value;
      if(missingOnly&&texture)continue;
      ctx.globalAlpha=bushOpacity(bush,x,y);
      if(texture)ctx.drawImage(texture,bush.x,bush.y,bush.w,bush.h);
      else {ctx.fillStyle='#28534d';ctx.fillRect(bush.x,bush.y,bush.w,bush.h);}
    }
    ctx.restore();
  }
}
