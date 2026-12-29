import type {MapConfig} from './protocol';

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

interface Blade {
  x:number;y:number;height:number;width:number;bend:number;
  body:string;shade:string;edge:string;frost:boolean;
}
const FOLIAGE=[
  ['#214847','#193b3d','#37665d'],
  ['#306052','#224a45','#487c6c'],
  ['#387260','#28544b','#64a18a'],
  ['#477b68','#315d56','#7aaf99'],
  ['#355e57','#24484a','#548579'],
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
  const ctx=canvas.getContext('2d')!;
  const w=canvas.width,h=canvas.height,rand=seededRandom(b.id);
  const integer=(lo:number,hi:number)=>lo+Math.floor(rand()*(hi-lo+1));
  const rect=(x:number,y:number,ww:number,hh:number,color:string)=>{
    ctx.fillStyle=color;ctx.fillRect(x,y,ww,hh);
  };
  // A continuous dark bed establishes the exact concealment footprint.
  rect(0,0,w,h,'#234846');
  const soil=['#1c3f3f','#244e49','#29534d','#305750','#203f42'];
  for(let i=0;i<w*h/15;i++){
    const x=integer(0,w-1),y=integer(0,h-1),width=integer(2,7);
    rect(x,y,width,integer(1,3),soil[integer(0,soil.length-1)]);
  }
  // Distinct tufts at jittered positions, not a repeated rectangular stamp.
  // Sort from back to front; shadows under a tuft give a real layered silhouette.
  const tufts:{x:number;y:number;blades:Blade[]}[]=[];
  for(let row=1;row<h+8;row+=7){
    const shift=integer(-3,3);
    for(let col=-2;col<w+5;col+=7){
      const x=col+shift+integer(-3,3),y=row+integer(-3,3);
      const count=integer(3,5), blades:Blade[]=[];
      for(let n=0;n<count;n++){
        const [body,shade,edge]=FOLIAGE[integer(0,FOLIAGE.length-1)];
        blades.push({
          x:x+integer(-3,3),y:y+integer(-1,2),
          height:integer(6,14),width:integer(2,4),bend:integer(-8,8),
          body,shade,edge,frost:rand()<.23,
        });
      }
      tufts.push({x,y,blades});
    }
  }
  tufts.sort((a,b)=>a.y-b.y);
  for(const tuft of tufts){
    rect(tuft.x-4,tuft.y-1,9,3,'#193c3b');
    for(const blade of tuft.blades)paintBlade(ctx,blade,wind);
  }
  // Keep an inset, low-contrast boundary matching the server region exactly.
  rect(0,0,w,1,'#66998a');rect(0,h-1,w,1,'#517e72');
  rect(0,0,1,h,'#66998a');rect(w-1,0,1,h,'#517e72');
  return canvas;
}

/** Cache three 2x pixel textures per bush. Only one composited image is drawn
 * per bush/frame; wind shifts the leaf tips by one pixel without fuzzy paths. */
export class BushArt {
  private map:MapConfig|null=null;
  private textures=new Map<string,Map<number,HTMLCanvasElement>>();

  draw(ctx:CanvasRenderingContext2D,map:MapConfig,x:number,y:number,time:number){
    if(this.map!==map){this.map=map;this.textures.clear();}
    ctx.save();
    ctx.imageSmoothingEnabled=false;
    for(const bush of map.bushes){
      let frames=this.textures.get(bush.id);
      if(!frames){frames=new Map();this.textures.set(bush.id,frames);}
      const wind=WIND[(Math.floor(time*3+bush.x*.005)%WIND.length+WIND.length)%WIND.length];
      let texture=frames.get(wind);
      if(!texture){texture=buildTexture(bush,wind);frames.set(wind,texture);}
      ctx.globalAlpha=bushOpacity(bush,x,y);
      ctx.drawImage(texture,bush.x,bush.y,bush.w,bush.h);
    }
    ctx.restore();
  }
}
