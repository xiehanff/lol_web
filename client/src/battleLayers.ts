import Phaser from 'phaser';

import type {WorldViewport} from './worldViewport';
import type {TerrainSprite} from './mapTiles';
import type {BattleSprite} from './battleSprite';
import type {NativeNameplateRequest} from './webglNameplates';
export type Painter=(ctx:CanvasRenderingContext2D)=>void;
export type ActorDecoration={
  x:number;y:number;shadowRx:number;shadowRy:number;shadowY:number;
  ring?:{rx:number;ry:number;outerRx:number;outerRy:number;color:string;team:string;width:number};
  foot?:{x:number;y:number};
  bar?:{x:number;y:number;hp:number;maxHp:number;width:number;color:string;lastHit:boolean};
};
export type NativeSpritePainter=(sprite:BattleSprite,x:number,y:number,w:number,h:number,alpha:number,after?:boolean,decoration?:ActorDecoration)=>CanvasRenderingContext2D|undefined;
export type ActorPainter=(ctx:CanvasRenderingContext2D,native?:NativeSpritePainter)=>void;
export interface BattleLayerRenderer{
  begin(x:number,y:number,zoom:number,density:number,background?:Painter,terrain?:readonly TerrainSprite[]):void;
  paintGround(paint:Painter,bounds?:readonly WorldViewport[]):void;
  paintForeground(paint:Painter,bounds?:readonly WorldViewport[]):void;
  actor(id:string,y:number,paint:ActorPainter,bounds?:WorldViewport):void;
  nativeSnow?(flakes:readonly {x:number;y:number;s:number;a:number}[]):void;
  nativeNameplate?(request:NativeNameplateRequest):void;
  nativeBushes?(sprites:readonly {key:string;image:CanvasImageSource;x:number;y:number;width:number;height:number;alpha:number}[]):void;
  finish():void;
}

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

export class BattleLayers implements BattleLayerRenderer {
  private readonly actors=new Map<string,CanvasPainter>();
  private readonly seen=new Set<string>();
  private readonly ground:CanvasPainter;
  private readonly foreground:CanvasPainter;
  private groundCommands:Painter[]=[];private foregroundCommands:Painter[]=[];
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
    this.seen.clear();this.groundCommands=[];this.foregroundCommands=[];this.ground.paint=ctx=>{for(const fn of this.groundCommands)this.screen(fn)(ctx);};this.foreground.paint=ctx=>{for(const fn of this.foregroundCommands)this.screen(fn)(ctx);};
    this.background.paint=background?this.world(background):paintEmptyBackground;
  }
  private screen(paint:Painter):Painter{return ctx=>{
    ctx.setTransform(this.density,0,0,this.density,0,0);ctx.imageSmoothingEnabled=false;paint(ctx);
  };}
  private world(paint:Painter):Painter{return ctx=>{
    const scale=this.zoom*this.density;
    ctx.setTransform(scale,0,0,scale,-this.x*scale,-this.y*scale);ctx.imageSmoothingEnabled=false;paint(ctx);
  };}
  paintGround(paint:Painter):void{this.groundCommands.push(paint);}
  paintForeground(paint:Painter):void{this.foregroundCommands.push(paint);}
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