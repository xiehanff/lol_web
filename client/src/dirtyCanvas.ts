export type PixelBounds={left:number;top:number;right:number;bottom:number};
type Matrix=Pick<DOMMatrix,'a'|'b'|'c'|'d'|'e'|'f'>;

export function transformedBounds(m:Matrix,x:number,y:number,w:number,h:number):PixelBounds{
  const p=[[x,y],[x+w,y],[x,y+h],[x+w,y+h]].map(([px,py])=>[px*m.a+py*m.c+m.e,px*m.b+py*m.d+m.f]);
  return {left:Math.min(...p.map(v=>v[0])),top:Math.min(...p.map(v=>v[1])),right:Math.max(...p.map(v=>v[0])),bottom:Math.max(...p.map(v=>v[1]))};
}
function merge(a:PixelBounds|undefined,b:PixelBounds):PixelBounds{
  return a?{left:Math.min(a.left,b.left),top:Math.min(a.top,b.top),right:Math.max(a.right,b.right),bottom:Math.max(a.bottom,b.bottom)}:b;
}
export function clipBounds(b:PixelBounds|undefined,width:number,height:number):PixelBounds|undefined{
  if(!b)return undefined;
  const r={left:Math.max(0,Math.floor(b.left)),top:Math.max(0,Math.floor(b.top)),right:Math.min(width,Math.ceil(b.right)),bottom:Math.min(height,Math.ceil(b.bottom))};
  return r.right>r.left&&r.bottom>r.top?r:undefined;
}

/** Tracks conservative pixel damage on a real local Canvas2D context.
 * Path/curve control points and ellipse bounding boxes intentionally
 * overestimate the paint footprint; unknown Path2D paints fall back to the
 * entire local surface, never silently clip a skill. */
export class DirtyCanvas{
  readonly canvas:HTMLCanvasElement;
  readonly ctx:CanvasRenderingContext2D;
  private dirty?:PixelBounds;
  private path?:PixelBounds;
  constructor(width:number,height:number){
    this.canvas=document.createElement('canvas');this.canvas.width=width;this.canvas.height=height;
    this.ctx=this.canvas.getContext('2d',{willReadFrequently:true})!;
    this.wrap();
  }
  resize(width:number,height:number):void{
    if(width!==this.canvas.width)this.canvas.width=width;
    if(height!==this.canvas.height)this.canvas.height=height;
  }
  clear():void{
    const c=this.ctx;c.setTransform(1,0,0,1,0,0);c.clearRect(0,0,this.canvas.width,this.canvas.height);
    this.dirty=this.path=undefined;
  }
  get bounds():PixelBounds|undefined{return clipBounds(this.dirty,this.canvas.width,this.canvas.height);}
  private scaledMargin(stroke:boolean):number{
    const c=this.ctx,m=c.getTransform(),scale=Math.max(Math.hypot(m.a,m.b),Math.hypot(m.c,m.d));
    return 2+(stroke?Math.max(c.lineWidth,c.lineJoin==='miter'?c.lineWidth*c.miterLimit:0)*scale:0)+Math.max(0,c.shadowBlur)*2+Math.abs(c.shadowOffsetX)+Math.abs(c.shadowOffsetY);
  }
  private mark(b:PixelBounds|undefined,stroke=false):void{
    if(this.ctx.globalAlpha<=0)return;
    if(!b)b={left:0,top:0,right:this.canvas.width,bottom:this.canvas.height};
    const p=this.scaledMargin(stroke);
    this.dirty=merge(this.dirty,{left:b.left-p,top:b.top-p,right:b.right+p,bottom:b.bottom+p});
  }
  private rect(x:number,y:number,w:number,h:number):PixelBounds{
    return transformedBounds(this.ctx.getTransform(),x,y,w,h);
  }
  private pathRect(x:number,y:number,w=0,h=0):void{
    this.path=merge(this.path,this.rect(x,y,w,h));
  }
  private wrap():void{
    const c=this.ctx,ops=c as unknown as Record<string,(...a:any[])=>any>;
    const hook=(name:string,before:(a:any[])=>void)=>{
      const original=ops[name];if(typeof original!=='function')return;
      ops[name]=(...args:any[])=>{before(args);return original.apply(c,args);};
    };
    hook('beginPath',()=>{this.path=undefined;});
    for(const op of ['moveTo','lineTo'])hook(op,a=>this.pathRect(a[0],a[1]));
    hook('rect',a=>this.pathRect(a[0],a[1],a[2],a[3]));
    hook('roundRect',a=>this.pathRect(a[0],a[1],a[2],a[3]));
    hook('arc',a=>{const r=Math.abs(a[2]);this.pathRect(a[0]-r,a[1]-r,r*2,r*2);});
    hook('ellipse',a=>{const r=Math.max(Math.abs(a[2]),Math.abs(a[3]));this.pathRect(a[0]-r,a[1]-r,r*2,r*2);});
    hook('arcTo',a=>{const r=Math.abs(a[4]);this.pathRect(a[0]-r,a[1]-r,r*2,r*2);this.pathRect(a[2]-r,a[3]-r,r*2,r*2);});
    hook('quadraticCurveTo',a=>{this.pathRect(a[0],a[1]);this.pathRect(a[2],a[3]);});
    hook('bezierCurveTo',a=>{this.pathRect(a[0],a[1]);this.pathRect(a[2],a[3]);this.pathRect(a[4],a[5]);});
    hook('fill',a=>this.mark(a[0] instanceof Path2D?undefined:this.path));
    hook('stroke',a=>this.mark(a[0] instanceof Path2D?undefined:this.path,true));
    hook('fillRect',a=>this.mark(this.rect(a[0],a[1],a[2],a[3])));
    hook('strokeRect',a=>this.mark(this.rect(a[0],a[1],a[2],a[3]),true));
    hook('drawImage',a=>{
      if(a.length===9)this.mark(this.rect(a[5],a[6],a[7],a[8]));
      else if(a.length===5)this.mark(this.rect(a[1],a[2],a[3],a[4]));
      else {
        const src=a[0],w=src.videoWidth??src.naturalWidth??src.width,h=src.videoHeight??src.naturalHeight??src.height;
        if(typeof w==='number'&&typeof h==='number')this.mark(this.rect(a[1],a[2],w,h));else this.mark(undefined);
      }
    });
    const text=(a:any[],stroke:boolean)=>{
      const text=String(a[0]),metrics=c.measureText(text),size=Number.parseFloat(c.font.match(/([\d.]+)px/)?.[1]??'16');
      const width=Math.max(metrics.width,a[3]??0)+size*2,height=size*4;
      // Conservative in every alignment/baseline, including outlined CJK.
      this.mark(this.rect(a[1]-width,a[2]-height/2,width*2,height),stroke);
    };
    hook('fillText',a=>text(a,false));hook('strokeText',a=>text(a,true));
    hook('putImageData',()=>this.mark(undefined));
  }
}
