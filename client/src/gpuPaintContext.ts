import {cleanPolygon,isConvexPolygon,intersectPolygon} from './paintPolygon';
export type Point={x:number;y:number};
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
type State={clip?:readonly Point[];matrix:DOMMatrix;fillStyle:Style;strokeStyle:Style;globalAlpha:number;lineWidth:number;lineJoin:CanvasLineJoin;lineCap:CanvasLineCap;miterLimit:number;lineDashOffset:number;dash:number[];shadowBlur:number;shadowColor:string;shadowOffsetX:number;shadowOffsetY:number;globalCompositeOperation:string;font:string;textAlign:CanvasTextAlign;textBaseline:CanvasTextBaseline;imageSmoothingEnabled:boolean;imageSmoothingQuality:ImageSmoothingQuality};
type Subpath={points:Point[];closed:boolean};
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
const sameMatrix=(m:DOMMatrix)=>[m.a,m.b,m.c,m.d,m.e,m.f].join(',');
const initial=(matrix:DOMMatrix):State=>({matrix,fillStyle:'#000000',strokeStyle:'#000000',globalAlpha:1,lineWidth:1,lineJoin:'miter',lineCap:'butt',miterLimit:10,lineDashOffset:0,dash:[],shadowBlur:0,shadowColor:'transparent',shadowOffsetX:0,shadowOffsetY:0,globalCompositeOperation:'source-over',font:'10px sans-serif',textAlign:'start',textBaseline:'alphabetic',imageSmoothingEnabled:true,imageSmoothingQuality:'low'});

/** A transactional recorder for the common Canvas vector subset. Unsupported
 * drawing (e.g. clip or complex text) throws before anything is submitted,
 * allowing only that bounded painter to use the exact Canvas fallback. */
export class GpuPaintContext{
  readonly commands:PaintCommand[]=[];
  private state:State;
  private stack:State[]=[];
  private paths:Subpath[]=[];
  readonly canvas:{width:number;height:number};
  constructor(matrix:DOMMatrix,width:number,height:number){this.state=initial(matrix);this.canvas={width,height};}
  asCanvas():CanvasRenderingContext2D{
    const self=this;
    return new Proxy(this,{
      get(target,p){if(p in target){const v=Reflect.get(target,p);return typeof v==='function'?v.bind(target):v;}
        if(p in self.state)return self.state[p as keyof State];
        throw new UnsupportedPaint('canvas property '+String(p));},
      set(target,p,value){if(p in self.state&&p!=='matrix'&&p!=='dash'){(self.state as unknown as Record<PropertyKey,unknown>)[p]=value;return true;}
        if(p in target)return Reflect.set(target,p,value);
        throw new UnsupportedPaint('canvas property '+String(p));}
    }) as unknown as CanvasRenderingContext2D;
  }
  save(){this.stack.push({...this.state,matrix:DOMMatrix.fromMatrix(this.state.matrix),dash:[...this.state.dash]});}
  restore(){const previous=this.stack.pop();if(previous)this.state=previous;}
  getTransform(){return DOMMatrix.fromMatrix(this.state.matrix);}
  setTransform(a:number,b:number,c:number,d:number,e:number,f:number){this.state.matrix=new DOMMatrix([a,b,c,d,e,f]);}
  translate(x:number,y:number){this.state.matrix.translateSelf(x,y);}
  rotate(r:number){this.state.matrix.rotateSelf(r*180/Math.PI);}
  scale(x:number,y:number){this.state.matrix.scaleSelf(x,y);}
  setLineDash(values:number[]){this.state.dash=values.length%2?[...values,...values]:[...values];}
  getLineDash(){return [...this.state.dash];}
  beginPath(){this.paths=[];}
  private point(x:number,y:number):Point{const p=this.state.matrix.transformPoint({x,y});return{x:p.x,y:p.y};}
  private last(){return this.paths.at(-1);}
  moveTo(x:number,y:number){this.paths.push({points:[this.point(x,y)],closed:false});}
  lineTo(x:number,y:number){if(!this.last())this.moveTo(x,y);else this.last()!.points.push(this.point(x,y));}
  closePath(){if(this.last())this.last()!.closed=true;}
  rect(x:number,y:number,w:number,h:number){this.moveTo(x,y);this.lineTo(x+w,y);this.lineTo(x+w,y+h);this.lineTo(x,y+h);this.closePath();}
  arc(x:number,y:number,r:number,start:number,end:number,ccw=false){this.ellipse(x,y,r,r,0,start,end,ccw);}
  ellipse(x:number,y:number,rx:number,ry:number,rotation:number,start:number,end:number,ccw=false){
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
  quadraticCurveTo(cx:number,cy:number,x:number,y:number){
    const p=this.last()?.points.at(-1);if(!p){this.moveTo(x,y);return;}
    const c=this.point(cx,cy),e=this.point(x,y);
    for(let i=1;i<=16;i++){const t=i/16,u=1-t;this.last()!.points.push({x:u*u*p.x+2*u*t*c.x+t*t*e.x,y:u*u*p.y+2*u*t*c.y+t*t*e.y});}
  }
  bezierCurveTo(x1:number,y1:number,x2:number,y2:number,x:number,y:number){
    const p=this.last()?.points.at(-1);if(!p){this.moveTo(x,y);return;}
    const a=this.point(x1,y1),b=this.point(x2,y2),e=this.point(x,y);
    for(let i=1;i<=24;i++){const t=i/24,u=1-t;this.last()!.points.push({x:u*u*u*p.x+3*u*u*t*a.x+3*u*t*t*b.x+t*t*t*e.x,y:u*u*u*p.y+3*u*u*t*a.y+3*u*t*t*b.y+t*t*t*e.y});}
  }
  clip(rule?:string){
    if(rule==='evenodd'||typeof rule==='object'||this.paths.length!==1)throw new UnsupportedPaint('complex clip');
    const p=cleanPolygon(this.paths[0].points);
    if(!isConvexPolygon(p))throw new UnsupportedPaint('nonconvex clip');
    this.state.clip=this.state.clip?intersectPolygon(p,this.state.clip):p;
  }
  private emit(command:PaintCommand):void{
    if(this.state.clip&&this.state.clip.length<3)return;
    this.commands.push({...command,clip:command.clip??this.state.clip});
  }
  private gradientPath(path:Subpath,gradient:PaintGradient):void{
    const m=this.state.matrix;
    if(sameMatrix(m)!==gradient.matrix)throw new UnsupportedPaint('gradient transform');
    const points=cleanPolygon(path.points),clip=this.state.clip?intersectPolygon(points,this.state.clip):points;
    if(clip.length<3)return;
    const inverse=m.inverse(),local=points.map(p=>inverse.transformPoint(p));
    const x=Math.min(...local.map(p=>p.x)),y=Math.min(...local.map(p=>p.y));
    const w=Math.max(...local.map(p=>p.x))-x,h=Math.max(...local.map(p=>p.y))-y;
    if(w<=0||h<=0)return;
    this.emit({kind:'gradient',gradient,rect:{x,y,w,h},...this.imagePlacement(x,y,w,h),clip});
  }
  arcTo(){throw new UnsupportedPaint('arcTo');}
  fillText(text:string,x:number,y:number,maxWidth?:number){this.text(false,text,x,y,maxWidth);}
  strokeText(text:string,x:number,y:number,maxWidth?:number){this.text(true,text,x,y,maxWidth);}
  private text(stroke:boolean,text:string,x:number,y:number,maxWidth?:number):void{
    const s=this.state,style=stroke?s.strokeStyle:s.fillStyle;
    if(style instanceof PaintGradient||s.globalCompositeOperation!=='source-over')throw new UnsupportedPaint('text style');
    const placement=this.imagePlacement(x,y,1,1);
    this.emit({kind:'text',text:String(text),color:style,stroke,font:s.font,align:s.textAlign,baseline:s.textBaseline,lineWidth:s.lineWidth,shadowColor:s.shadowColor,shadowBlur:s.shadowBlur,shadowOffsetX:s.shadowOffsetX,shadowOffsetY:s.shadowOffsetY,maxWidth,...placement});
  }
  clearRect(){throw new UnsupportedPaint('clear');}
  measureText(text:string){const c=scratchContext();c.font=this.state.font;return c.measureText(text);}
  createLinearGradient(...args:number[]){return new PaintGradient('linear',args,sameMatrix(this.state.matrix));}
  createRadialGradient(...args:number[]){return new PaintGradient('radial',args,sameMatrix(this.state.matrix));}
  private check(){
    if(this.state.globalCompositeOperation!=='source-over'||this.state.shadowBlur||this.state.shadowOffsetX||this.state.shadowOffsetY)throw new UnsupportedPaint('blend or shadow');
  }
  private vector(kind:'fill'|'stroke',path:Subpath,style:Style){
    this.check();if(path.points.length<2)return;
    if(style instanceof PaintGradient&&kind==='fill'){this.gradientPath(path,style);return;}
    const c=colorOf(style),alpha=c.alpha*this.state.globalAlpha;if(alpha<=0)return;
    const m=this.state.matrix,width=this.state.lineWidth*Math.max(Math.hypot(m.a,m.b),Math.hypot(m.c,m.d));
    if(kind==='stroke'&&this.state.dash.some(d=>d>0)){
      // Preserve dash cadence using transformed segment lengths.
      const scale=Math.hypot(m.a,m.b),dash=this.state.dash.map(d=> Math.max(.001,d*scale));let i=0,remaining=dash[0],on=true;
      const cycle=dash.reduce((a,b)=>a+b,0),offset=((this.state.lineDashOffset*scale%cycle)+cycle)%cycle;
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
  fill(rule?:string){
    if(typeof rule==='object'||rule==='evenodd'||this.paths.length>1)throw new UnsupportedPaint('complex fill');
    for(const p of this.paths)this.vector('fill',p,this.state.fillStyle);
  }
  stroke(path?:Path2D){if(path)throw new UnsupportedPaint('path2d');for(const p of this.paths)this.vector('stroke',p,this.state.strokeStyle);}
  private rectangle(x:number,y:number,w:number,h:number):Subpath{return{points:[this.point(x,y),this.point(x+w,y),this.point(x+w,y+h),this.point(x,y+h)],closed:true};}
  private imagePlacement(x:number,y:number,w:number,h:number){
    const m=this.state.matrix,sx=Math.hypot(m.a,m.b),sy=Math.hypot(m.c,m.d);
    if(m.a*m.d-m.b*m.c<=0||Math.abs(m.a*m.c+m.b*m.d)>1e-6||w<0||h<0)throw new UnsupportedPaint('image affine');
    const pos=this.point(x,y);return{x:pos.x,y:pos.y,w:w*sx,h:h*sy,angle:Math.atan2(m.b,m.a),alpha:this.state.globalAlpha};
  }
  fillRect(x:number,y:number,w:number,h:number){
    if(this.state.fillStyle instanceof PaintGradient){
      this.check();
      if(sameMatrix(this.state.matrix)!==this.state.fillStyle.matrix||w<=0||h<=0)throw new UnsupportedPaint('gradient transform');
      this.emit({kind:'gradient',gradient:this.state.fillStyle,rect:{x,y,w,h},...this.imagePlacement(x,y,w,h)});
    }else this.vector('fill',this.rectangle(x,y,w,h),this.state.fillStyle);
  }
  strokeRect(x:number,y:number,w:number,h:number){this.vector('stroke',this.rectangle(x,y,w,h),this.state.strokeStyle);}
  drawImage(source:CanvasImageSource,...a:number[]){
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
