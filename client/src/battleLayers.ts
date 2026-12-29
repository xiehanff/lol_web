import Phaser from 'phaser';
import {mapViewportSlice} from './mapViewportSlice';

type Painter=(ctx:CanvasRenderingContext2D)=>void;

/** Integrates the existing Canvas painters into Phaser's sorted display list.
 * Paint directly into its back buffer, rather than copying two full-screen
 * CanvasTextures and one temporary texture per actor every frame. */
class CanvasPainter extends Phaser.GameObjects.Extern{
  paint?:Painter;
  renderCanvas(renderer:Phaser.Renderer.Canvas.CanvasRenderer):void{
    if(!this.paint)return;
    const ctx=renderer.currentContext;
    ctx.save();
    try{this.paint(ctx);}finally{ctx.restore();}
  }
}

export class BattleLayers {
  private readonly actors=new Map<string,CanvasPainter>();
  private readonly seen=new Set<string>();
  private readonly ground:CanvasPainter;
  private readonly foreground:CanvasPainter;
  private readonly background:CanvasPainter;
  private mapBitmap:ImageBitmap|null=null;
  private mapFallbackCanvas:HTMLCanvasElement|null=null;
  private mapWidth=0;private mapHeight=0;private mapVisible=false;
  private mapCanvas:HTMLCanvasElement|null=null;
  private x=0;private y=0;private zoom=1;private density=1;
  constructor(private readonly scene:Phaser.Scene){
    this.background=this.make(-10000);this.ground=this.make(-1000);this.foreground=this.make(10000);
    scene.events.once('shutdown',()=>{this.mapCanvas=null;this.mapBitmap?.close();this.mapBitmap=null;this.mapFallbackCanvas=null;});
  }
  private make(depth:number):CanvasPainter{
    const node=new CanvasPainter(this.scene);node.setDepth(depth);this.scene.add.existing(node);return node;
  }
  setMap(canvas:HTMLCanvasElement,width:number,height:number,visible=true):void{
    this.mapVisible=visible||this.mapVisible;this.mapWidth=width;this.mapHeight=height;
    if(this.mapCanvas===canvas)return;
    this.mapCanvas=canvas;
    // CanvasTexture eagerly reads the entire map through getImageData. On a
    // 7200-unit map this took 203ms on the main thread. Materialize asynchronously.
    if(typeof createImageBitmap==='function'&&canvas.width>64){
      void createImageBitmap(canvas).then(bitmap=>{if(this.mapCanvas!==canvas){bitmap.close();return;}this.mapBitmap?.close();this.mapBitmap=bitmap;},()=>{if(this.mapCanvas===canvas){this.mapBitmap?.close();this.mapBitmap=null;this.mapFallbackCanvas=canvas;}});
    }else {this.mapBitmap?.close();this.mapBitmap=null;this.mapFallbackCanvas=canvas;}
  }
  begin(x:number,y:number,zoom:number,density:number):void{
    this.x=x;this.y=y;this.zoom=zoom;this.density=density;
    this.seen.clear();this.ground.paint=undefined;this.foreground.paint=undefined;
    this.background.paint=this.mapVisible&&this.mapCanvas?this.world(ctx=>{
      const source=this.mapBitmap??this.mapFallbackCanvas;if(!source)return;
      const slice=mapViewportSlice(this.mapWidth,this.mapHeight,source.width,source.height,this.x,this.y,this.scene.scale.width/(this.density*this.zoom),this.scene.scale.height/(this.density*this.zoom));
      if(slice)ctx.drawImage(source,slice.sx,slice.sy,slice.sw,slice.sh,slice.x,slice.y,slice.w,slice.h);
    }):undefined;
  }
  private screen(paint:Painter):Painter{return ctx=>{
    ctx.setTransform(this.density,0,0,this.density,0,0);ctx.imageSmoothingEnabled=false;paint(ctx);
  };}
  private world(paint:Painter):Painter{return ctx=>{
    const scale=this.zoom*this.density;
    ctx.setTransform(scale,0,0,scale,-this.x*scale,-this.y*scale);ctx.imageSmoothingEnabled=false;paint(ctx);
  };}
  paintGround(paint:Painter):void{this.ground.paint=this.screen(paint);}
  paintForeground(paint:Painter):void{this.foreground.paint=this.screen(paint);}
  actor(id:string,y:number,paint:Painter):void{
    this.seen.add(id);let node=this.actors.get(id);
    if(!node){node=this.make(y);this.actors.set(id,node);}
    if(node.depth!==y)node.setDepth(y);node.paint=this.world(paint);
  }
  finish():void{
    for(const [id,node] of this.actors)if(!this.seen.has(id)){node.destroy();this.actors.delete(id);}
  }
}
