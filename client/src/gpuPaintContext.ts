import {cleanPolygon,isConvexPolygon,intersectPolygon} from './paintPolygon';
export type Point={x:number;y:number};
export type Mat={a:number;b:number;c:number;d:number;e:number;f:number};
export class UnsupportedPaint extends Error{}
export type GradientStop={at:number;color:string};
export class PaintGradient{
  readonly stops:GradientStop[]=[];
  constructor(readonly kind:'linear'|'radial',readonly args:number[],readonly matrix:string){}
  addColorStop(at:number,color:string):void{this.stops.push({at,color});}
}
export type PaintCommand=(
  | {kind:'fill'|'stroke';points:Point[];closed:boolean;color:number;alpha:number;width:number}
  | {kind:'image';source:CanvasImageSource;crop?:{x:number;y:number;w:number;h:number};x:number;y:number;w:number;h:number;angle:number;alpha:number}
  | {kind:'gradient';gradient:PaintGradient;rect:{x:number;y:number;w:number;h:number};x:number;y:number;w:number;h:number;angle:number;alpha:number}
  | TextPaintCommand)&{clip?:readonly Point[]};
export type TextPaintCommand={kind:'text';text:string;color:string;stroke:boolean;font:string;align:CanvasTextAlign;baseline:CanvasTextBaseline;lineWidth:number;shadowColor:string;shadowBlur:number;shadowOffsetX:number;shadowOffsetY:number;maxWidth?:number;x:number;y:number;w:number;h:number;angle:number;alpha:number};

type Style=string|PaintGradient;
type State={clipState?:readonly Point[];matrix:Mat;fillStyle:Style;strokeStyle:Style;globalAlpha:number;lineWidth:number;lineJoin:CanvasLineJoin;lineCap:CanvasLineCap;miterLimit:number;lineDashOffset:number;dash:number[];shadowBlur:number;shadowColor:string;shadowOffsetX:number;shadowOffsetY:number;globalCompositeOperation:string;font:string;textAlign:CanvasTextAlign;textBaseline:CanvasTextBaseline;imageSmoothingEnabled:boolean;imageSmoothingQuality:ImageSmoothingQuality};
type Subpath={points:Point[];closed:boolean};
const EMPTY_DASH:number[]=[];
const IDENTITY:Mat={a:1,b:0,c:0,d:1,e:0,f:0};
const colors=new Map<string,{color:number;alpha:number}>();
let scratch:CanvasRenderingContext2D|undefined;
function scratchContext(){return scratch??(scratch=document.createElement('canvas').getContext('2d')!);}
function colorOf(value:Style):{color:number;alpha:number}{
  if(value instanceof PaintGradient)throw new UnsupportedPaint('gradient path');
  const old=colors.get(value);if(old)return old;
  const ctx=scratchContext();ctx.fillStyle='#000000';ctx.fillStyle=value;const css=String(ctx.fillStyle);
  let result:{color:number;alpha:number};
  if(css.startsWith('#')){
    const hex=css.slice(1);result={color:Number.parseInt(hex.length===3?hex.split('').map(c=>c+c).join(''):hex.slice(0,6),16),alpha:hex.length===8?Number.parseInt(hex.slice(6),16)/255:1};
  }else{
    const n=css.match(/[\d.]+/g)?.map(Number)??[0,0,0,1];
    result={color:(n[0]<<16)|(n[1]<<8)|n[2],alpha:n[3]??1};
  }
  if(colors.size>2048)colors.clear();colors.set(value,result);return result;
}
const sameMatrix=(m:Mat)=>`${m.a},${m.b},${m.c},${m.d},${m.e},${m.f}`;
const cloneMatrix=(m:Mat):Mat=>({a:m.a,b:m.b,c:m.c,d:m.d,e:m.e,f:m.f});

/** Direct recorder for the common Canvas vector subset (no Proxy overhead).
 * Unsupported drawing throws before anything is submitted, allowing only that
 * bounded painter to use the exact Canvas fallback. */
export class GpuPaintContext{
  readonly commands:PaintCommand[]=[];
  readonly canvas:{width:number;height:number};
  private matrix:Mat;
  private clipState?:readonly Point[];
  private dash:number[]=EMPTY_DASH;
  private stack:State[]=[];
  private paths:Subpath[]=[];
  fillStyle:Style='#000000';
  strokeStyle:Style='#000000';
  globalAlpha=1;
  lineWidth=1;
  lineJoin:CanvasLineJoin='miter';
  lineCap:CanvasLineCap='butt';
  miterLimit=10;
  lineDashOffset=0;
  shadowBlur=0;
  shadowColor='transparent';
  shadowOffsetX=0;
  shadowOffsetY=0;
  globalCompositeOperation='source-over';
  font='10px sans-serif';
  textAlign:CanvasTextAlign='start';
  textBaseline:CanvasTextBaseline='alphabetic';
  imageSmoothingEnabled=true;
  imageSmoothingQuality:ImageSmoothingQuality='low';

  constructor(matrix:Mat|DOMMatrix=IDENTITY,width=0,height=0){
    this.matrix=cloneMatrix(matrix);
    this.canvas={width,height};
  }
  asCanvas():CanvasRenderingContext2D{return this as unknown as CanvasRenderingContext2D;}
  set filter(_value:string){throw new UnsupportedPaint('canvas property filter');}
  get filter():string{return 'none';}
  roundRect(){throw new UnsupportedPaint('canvas property roundRect');}
  transform(){throw new UnsupportedPaint('canvas property transform');}
  resetTransform(){throw new UnsupportedPaint('canvas property resetTransform');}
  createPattern(){throw new UnsupportedPaint('canvas property createPattern');}
  putImageData(){throw new UnsupportedPaint('canvas property putImageData');}
  getImageData(){throw new UnsupportedPaint('canvas property getImageData');}

  save():void{
    this.stack.push({
      clipState:this.clipState,matrix:cloneMatrix(this.matrix),
      fillStyle:this.fillStyle,strokeStyle:this.strokeStyle,globalAlpha:this.globalAlpha,
      lineWidth:this.lineWidth,lineJoin:this.lineJoin,lineCap:this.lineCap,miterLimit:this.miterLimit,
      lineDashOffset:this.lineDashOffset,dash:this.dash.length?this.dash.slice():EMPTY_DASH,
      shadowBlur:this.shadowBlur,shadowColor:this.shadowColor,shadowOffsetX:this.shadowOffsetX,shadowOffsetY:this.shadowOffsetY,
      globalCompositeOperation:this.globalCompositeOperation,font:this.font,
      textAlign:this.textAlign,textBaseline:this.textBaseline,
      imageSmoothingEnabled:this.imageSmoothingEnabled,imageSmoothingQuality:this.imageSmoothingQuality,
    });
  }
  restore():void{
    const s=this.stack.pop();if(!s)return;
    this.clipState=s.clipState;this.matrix=s.matrix;
    this.fillStyle=s.fillStyle;this.strokeStyle=s.strokeStyle;this.globalAlpha=s.globalAlpha;
    this.lineWidth=s.lineWidth;this.lineJoin=s.lineJoin;this.lineCap=s.lineCap;this.miterLimit=s.miterLimit;
    this.lineDashOffset=s.lineDashOffset;this.dash=s.dash;
    this.shadowBlur=s.shadowBlur;this.shadowColor=s.shadowColor;this.shadowOffsetX=s.shadowOffsetX;this.shadowOffsetY=s.shadowOffsetY;
    this.globalCompositeOperation=s.globalCompositeOperation;this.font=s.font;
    this.textAlign=s.textAlign;this.textBaseline=s.textBaseline;
    this.imageSmoothingEnabled=s.imageSmoothingEnabled;this.imageSmoothingQuality=s.imageSmoothingQuality;
  }
  getTransform():DOMMatrix{const m=this.matrix;return new DOMMatrix([m.a,m.b,m.c,m.d,m.e,m.f]);}
  setTransform(a:number,b:number,c:number,d:number,e:number,f:number):void{this.matrix={a,b,c,d,e,f};}
  translate(x:number,y:number):void{const m=this.matrix;m.e+=m.a*x+m.c*y;m.f+=m.b*x+m.d*y;}
  rotate(r:number):void{
    const m=this.matrix,c=Math.cos(r),s=Math.sin(r),a=m.a,b=m.b,cc=m.c,d=m.d;
    m.a=a*c+cc*s;m.b=b*c+d*s;m.c=cc*c-a*s;m.d=d*c-b*s;
  }
  scale(x:number,y:number):void{const m=this.matrix;m.a*=x;m.b*=x;m.c*=y;m.d*=y;}
  setLineDash(values:number[]):void{this.dash=values.length===0?EMPTY_DASH:values.length%2?[...values,...values]:[...values];}
  getLineDash():number[]{return this.dash.length?[...this.dash]:[];}
  beginPath():void{this.paths=[];}
  private point(x:number,y:number):Point{const m=this.matrix;return{x:m.a*x+m.c*y+m.e,y:m.b*x+m.d*y+m.f};}
  private last():Subpath|undefined{return this.paths.at(-1);}
  moveTo(x:number,y:number):void{this.paths.push({points:[this.point(x,y)],closed:false});}
  lineTo(x:number,y:number):void{const l=this.last();if(!l)this.moveTo(x,y);else l.points.push(this.point(x,y));}
  closePath():void{const l=this.last();if(l)l.closed=true;}
  rect(x:number,y:number,w:number,h:number):void{this.moveTo(x,y);this.lineTo(x+w,y);this.lineTo(x+w,y+h);this.lineTo(x,y+h);this.closePath();}
  arc(x:number,y:number,r:number,start:number,end:number,ccw=false):void{this.ellipse(x,y,r,r,0,start,end,ccw);}
  ellipse(x:number,y:number,rx:number,ry:number,rotation:number,start:number,end:number,ccw=false):void{
    if(![x,y,rx,ry,rotation,start,end].every(Number.isFinite))return;
    if(rx<0||ry<0)throw new UnsupportedPaint('ellipse radius');
    let delta=end-start;
    if(ccw){if(delta<=-Math.PI*2)delta=-Math.PI*2;else if(delta>0)delta=delta%(Math.PI*2)-(delta%(Math.PI*2)===0?0:Math.PI*2);}
    else {if(delta>=Math.PI*2)delta=Math.PI*2;else if(delta<0)delta=delta%(Math.PI*2)+(delta%(Math.PI*2)===0?0:Math.PI*2);}
    const segments=Math.max(2,Math.min(96,Math.ceil(Math.abs(delta)*Math.sqrt(Math.max(rx,ry)+1)/2))),c=Math.cos(rotation),s=Math.sin(rotation);
    for(let i=0;i<=segments;i++){
      const a=start+delta*i/segments,dx=Math.cos(a)*rx,dy=Math.sin(a)*ry;
      this.lineTo(x+dx*c-dy*s,y+dx*s+dy*c);
    }
  }
  quadraticCurveTo(cx:number,cy:number,x:number,y:number):void{
    const p=this.last()?.points.at(-1);if(!p){this.moveTo(x,y);return;}
    const c=this.point(cx,cy),e=this.point(x,y),pts=this.last()!.points;
    for(let i=1;i<=16;i++){const t=i/16,u=1-t;pts.push({x:u*u*p.x+2*u*t*c.x+t*t*e.x,y:u*u*p.y+2*u*t*c.y+t*t*e.y});}
  }
  bezierCurveTo(x1:number,y1:number,x2:number,y2:number,x:number,y:number):void{
    const p=this.last()?.points.at(-1);if(!p){this.moveTo(x,y);return;}
    const a=this.point(x1,y1),b=this.point(x2,y2),e=this.point(x,y),pts=this.last()!.points;
    for(let i=1;i<=24;i++){const t=i/24,u=1-t;pts.push({x:u*u*u*p.x+3*u*u*t*a.x+3*u*t*t*b.x+t*t*t*e.x,y:u*u*u*p.y+3*u*u*t*a.y+3*u*t*t*b.y+t*t*t*e.y});}
  }
  clip(rule?:string):void{
    if(rule==='evenodd'||typeof rule==='object'||this.paths.length!==1)throw new UnsupportedPaint('complex clip');
    const p=cleanPolygon(this.paths[0].points);
    if(!isConvexPolygon(p))throw new UnsupportedPaint('nonconvex clip');
    this.clipState=this.clipState?intersectPolygon(p,this.clipState):p;
  }
  private emit(command:PaintCommand):void{
    if(this.clipState&&this.clipState.length<3)return;
    this.commands.push({...command,clip:command.clip??this.clipState});
  }
  private gradientPath(path:Subpath,gradient:PaintGradient):void{
    const m=this.matrix;
    if(sameMatrix(m)!==gradient.matrix)throw new UnsupportedPaint('gradient transform');
    const points=cleanPolygon(path.points),clip=this.clipState?intersectPolygon(points,this.clipState):points;
    if(clip.length<3)return;
    const det=m.a*m.d-m.b*m.c;
    if(!det)throw new UnsupportedPaint('gradient transform');
    let x=Infinity,y=Infinity,maxX=-Infinity,maxY=-Infinity;
    for(const p of points){
      const dx=p.x-m.e,dy=p.y-m.f,lx=(m.d*dx-m.c*dy)/det,ly=(m.a*dy-m.b*dx)/det;
      if(lx<x)x=lx;if(lx>maxX)maxX=lx;if(ly<y)y=ly;if(ly>maxY)maxY=ly;
    }
    const w=maxX-x,h=maxY-y;
    if(w<=0||h<=0)return;
    this.emit({kind:'gradient',gradient,rect:{x,y,w,h},...this.imagePlacement(x,y,w,h),clip});
  }
  arcTo(){throw new UnsupportedPaint('arcTo');}
  fillText(text:string,x:number,y:number,maxWidth?:number):void{this.text(false,text,x,y,maxWidth);}
  strokeText(text:string,x:number,y:number,maxWidth?:number):void{this.text(true,text,x,y,maxWidth);}
  private text(stroke:boolean,text:string,x:number,y:number,maxWidth?:number):void{
    const style=stroke?this.strokeStyle:this.fillStyle;
    if(style instanceof PaintGradient||this.globalCompositeOperation!=='source-over')throw new UnsupportedPaint('text style');
    const placement=this.imagePlacement(x,y,1,1);
    this.emit({kind:'text',text:String(text),color:style,stroke,font:this.font,align:this.textAlign,baseline:this.textBaseline,lineWidth:this.lineWidth,shadowColor:this.shadowColor,shadowBlur:this.shadowBlur,shadowOffsetX:this.shadowOffsetX,shadowOffsetY:this.shadowOffsetY,maxWidth,...placement});
  }
  clearRect(){throw new UnsupportedPaint('clear');}
  measureText(text:string){const c=scratchContext();c.font=this.font;return c.measureText(text);}
  createLinearGradient(...args:number[]){return new PaintGradient('linear',args,sameMatrix(this.matrix));}
  createRadialGradient(...args:number[]){return new PaintGradient('radial',args,sameMatrix(this.matrix));}
  private check():void{
    if(this.globalCompositeOperation!=='source-over'||this.shadowBlur||this.shadowOffsetX||this.shadowOffsetY)throw new UnsupportedPaint('blend or shadow');
  }
  private vector(kind:'fill'|'stroke',path:Subpath,style:Style):void{
    this.check();if(path.points.length<2)return;
    if(style instanceof PaintGradient&&kind==='fill'){this.gradientPath(path,style);return;}
    const c=colorOf(style),alpha=c.alpha*this.globalAlpha;if(alpha<=0)return;
    const m=this.matrix,width=this.lineWidth*Math.max(Math.hypot(m.a,m.b),Math.hypot(m.c,m.d));
    if(kind==='stroke'&&this.dash.some(d=>d>0)){
      // Preserve dash cadence using transformed segment lengths.
      const scale=Math.hypot(m.a,m.b),dash=this.dash.map(d=>Math.max(.001,d*scale));let i=0,remaining=dash[0],on=true;
      const cycle=dash.reduce((a,b)=>a+b,0),offset=((this.lineDashOffset*scale%cycle)+cycle)%cycle;
      let skip=offset;
      while(skip>remaining){skip-=remaining;i=(i+1)%dash.length;remaining=dash[i];on=i%2===0;}remaining-=skip;
      const pts=path.closed?[...path.points,path.points[0]]:path.points;
      for(let n=1;n<pts.length;n++){
        const a=pts[n-1],b=pts[n],len=Math.hypot(b.x-a.x,b.y-a.y);let at=0;
        while(at<len-1e-6){const step=Math.min(len-at,remaining),t0=at/len,t1=(at+step)/len;
          if(on&&step>0)this.emit({kind:'stroke',points:[{x:a.x+(b.x-a.x)*t0,y:a.y+(b.y-a.y)*t0},{x:a.x+(b.x-a.x)*t1,y:a.y+(b.y-a.y)*t1}],closed:false,color:c.color,alpha,width});
          at+=step;remaining-=step;if(remaining<=1e-6){i=(i+1)%dash.length;remaining=dash[i];on=i%2===0;}
        }
      }
    }else this.emit({kind,points:path.points.slice(),closed:kind==='fill'||path.closed,color:c.color,alpha,width});
  }
  fill(rule?:string):void{
    if(typeof rule==='object'||rule==='evenodd'||this.paths.length>1)throw new UnsupportedPaint('complex fill');
    for(const p of this.paths)this.vector('fill',p,this.fillStyle);
  }
  stroke(path?:Path2D):void{if(path)throw new UnsupportedPaint('path2d');for(const p of this.paths)this.vector('stroke',p,this.strokeStyle);}
  private rectangle(x:number,y:number,w:number,h:number):Subpath{return{points:[this.point(x,y),this.point(x+w,y),this.point(x+w,y+h),this.point(x,y+h)],closed:true};}
  private imagePlacement(x:number,y:number,w:number,h:number){
    const m=this.matrix,sx=Math.hypot(m.a,m.b),sy=Math.hypot(m.c,m.d);
    if(m.a*m.d-m.b*m.c<=0||Math.abs(m.a*m.c+m.b*m.d)>1e-6||w<0||h<0)throw new UnsupportedPaint('image affine');
    const pos=this.point(x,y);return{x:pos.x,y:pos.y,w:w*sx,h:h*sy,angle:Math.atan2(m.b,m.a),alpha:this.globalAlpha};
  }
  fillRect(x:number,y:number,w:number,h:number):void{
    if(this.fillStyle instanceof PaintGradient){
      this.check();
      if(sameMatrix(this.matrix)!==this.fillStyle.matrix||w<=0||h<=0)throw new UnsupportedPaint('gradient transform');
      this.emit({kind:'gradient',gradient:this.fillStyle,rect:{x,y,w,h},...this.imagePlacement(x,y,w,h)});
    }else this.vector('fill',this.rectangle(x,y,w,h),this.fillStyle);
  }
  strokeRect(x:number,y:number,w:number,h:number):void{this.vector('stroke',this.rectangle(x,y,w,h),this.strokeStyle);}
  drawImage(source:CanvasImageSource,...a:number[]):void{
    this.check();
    const image=source as HTMLImageElement,w=image.naturalWidth||image.width,h=image.naturalHeight||image.height;
    let crop:{x:number;y:number;w:number;h:number}|undefined,x:number,y:number,dw:number,dh:number;
    if(a.length===8){crop={x:a[0],y:a[1],w:a[2],h:a[3]};[x,y,dw,dh]=a.slice(4);}
    else if(a.length===4){[x,y,dw,dh]=a;}
    else if(a.length===2){[x,y]=a;dw=w;dh=h;}
    else throw new UnsupportedPaint('drawImage overload');
    this.emit({kind:'image',source,crop,...this.imagePlacement(x,y,dw,dh)});
  }
}
