import type {TextPaintCommand} from './gpuPaintContext';
type TextAsset={canvas:HTMLCanvasElement;left:number;top:number;width:number;height:number;bytes:number;stamp:number};
const MAX_BYTES=16*1024*1024;

/** Glyphs retain exact Canvas font metrics and styling, but their pixels are
 * uploaded only once per text/style/density rather than every game frame. */
export class NativeTextCache{
  private readonly cache=new Map<string,TextAsset>();
  private readonly measure=document.createElement('canvas').getContext('2d')!;
  private bytes=0;
  constructor(private readonly onEvict?:(canvas:HTMLCanvasElement)=>void){}
  clear():void{
    if(this.onEvict)for(const a of this.cache.values())this.onEvict(a.canvas);
    this.cache.clear();this.bytes=0;
  }
  get(c:TextPaintCommand,density:number,frame:number):TextAsset{
    const key=JSON.stringify([c.text,c.color,c.stroke,c.font,c.align,c.baseline,c.lineWidth,c.shadowColor,c.shadowBlur,c.shadowOffsetX,c.shadowOffsetY,c.maxWidth,density]);
    const old=this.cache.get(key);if(old){old.stamp=frame;return old;}
    const m=this.measure;
    m.font=c.font;m.textAlign=c.align;m.textBaseline=c.baseline;
    const metrics=m.measureText(c.text);
    const pad=2+(c.stroke?c.lineWidth:0)+c.shadowBlur*2+Math.abs(c.shadowOffsetX)+Math.abs(c.shadowOffsetY);
    const left=Math.floor(-metrics.actualBoundingBoxLeft-pad),top=Math.floor(-metrics.actualBoundingBoxAscent-pad);
    const width=Math.max(1,Math.ceil(metrics.actualBoundingBoxRight-left+pad)),height=Math.max(1,Math.ceil(metrics.actualBoundingBoxDescent-top+pad));
    const canvas=document.createElement('canvas');canvas.width=Math.ceil(width*density);canvas.height=Math.ceil(height*density);
    const ctx=canvas.getContext('2d')!;
    ctx.setTransform(density,0,0,density,-left*density,-top*density);
    ctx.font=c.font;ctx.textAlign=c.align;ctx.textBaseline=c.baseline;
    ctx.shadowColor=c.shadowColor;ctx.shadowBlur=c.shadowBlur*density;ctx.shadowOffsetX=c.shadowOffsetX*density;ctx.shadowOffsetY=c.shadowOffsetY*density;
    ctx.lineWidth=c.lineWidth;ctx.fillStyle=ctx.strokeStyle=c.color;
    if(c.stroke){if(c.maxWidth===undefined)ctx.strokeText(c.text,0,0);else ctx.strokeText(c.text,0,0,c.maxWidth);}
    else{if(c.maxWidth===undefined)ctx.fillText(c.text,0,0);else ctx.fillText(c.text,0,0,c.maxWidth);}
    const bytes=canvas.width*canvas.height*4;
    const asset={canvas,left,top,width:canvas.width/density,height:canvas.height/density,bytes,stamp:frame};
    this.cache.set(key,asset);this.bytes+=bytes;
    if(this.bytes>MAX_BYTES)for(const [k,a] of [...this.cache].sort((a,b)=>a[1].stamp-b[1].stamp)){
      if(a.stamp===frame)continue;this.cache.delete(k);this.bytes-=a.bytes;this.onEvict?.(a.canvas);if(this.bytes<=MAX_BYTES)break;
    }
    return asset;
  }
}
