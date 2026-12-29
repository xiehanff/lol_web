import Phaser from 'phaser';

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
  private x=0;private y=0;private zoom=1;private density=1;
  constructor(private readonly scene:Phaser.Scene){
    this.background=this.make(-10000);this.background.paint=paintEmptyBackground;this.ground=this.make(-1000);this.foreground=this.make(10000);
  }
  private make(depth:number):CanvasPainter{
    const node=new CanvasPainter(this.scene);node.setDepth(depth);this.scene.add.existing(node);return node;
  }
  begin(x:number,y:number,zoom:number,density:number,background?:Painter):void{
    this.x=x;this.y=y;this.zoom=zoom;this.density=density;
    this.seen.clear();this.ground.paint=undefined;this.foreground.paint=undefined;
    this.background.paint=background?this.world(background):paintEmptyBackground;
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

function paintEmptyBackground(ctx:CanvasRenderingContext2D):void{
  ctx.setTransform(1,0,0,1,0,0);
  ctx.fillStyle='#071222';ctx.fillRect(0,0,ctx.canvas.width,ctx.canvas.height);
}