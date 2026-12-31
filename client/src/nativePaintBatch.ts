import Phaser from 'phaser';
import {GpuPaintContext,UnsupportedPaint,type PaintCommand,type PaintGradient,type Point} from './gpuPaintContext';
import type {NativeSpriteAtlas} from './nativeSpriteAtlas';
import {NativeTextCache} from './nativeTextCache';
import type {Painter} from './battleLayers';

type Slot={kind:'graphics'|'image';node:Phaser.GameObjects.Graphics|Phaser.GameObjects.Image;mask?:Phaser.Display.Masks.GeometryMask;shape?:Phaser.GameObjects.Graphics};
const GRADIENT_PX=256;
type GradientAsset={canvas:HTMLCanvasElement;stamp:number};
/** One bounded cache for the entire battle, not a per-actor allocation. */
export class NativePaintResources{
  private readonly gradients=new Map<string,GradientAsset>();
  readonly texts:NativeTextCache;
  constructor(private readonly onEvict?:(canvas:HTMLCanvasElement)=>void){
    this.texts=new NativeTextCache(onEvict);
  }
  clear():void{
    if(this.onEvict)for(const v of this.gradients.values())this.onEvict(v.canvas);
    this.gradients.clear();this.texts.clear();
  }
  gradient(g:PaintGradient,rect:{x:number;y:number;w:number;h:number},frame:number):HTMLCanvasElement{
    const a=g.args.map((n,i)=>g.kind==='radial'?[0,3].includes(i)?(n-rect.x)/rect.w:[1,4].includes(i)?(n-rect.y)/rect.h:n/Math.max(rect.w,rect.h):i%2===0?(n-rect.x)/rect.w:(n-rect.y)/rect.h);
    const key=JSON.stringify([g.kind,a.map(n=>Math.round(n*1000)/1000),g.stops,Math.round(rect.w/rect.h*1000)/1000]);
    const cached=this.gradients.get(key);if(cached){cached.stamp=frame;return cached.canvas;}
    const canvas=document.createElement('canvas');canvas.width=canvas.height=GRADIENT_PX;
    const ctx=canvas.getContext('2d')!;ctx.setTransform(GRADIENT_PX/rect.w,0,0,GRADIENT_PX/rect.h,-rect.x*GRADIENT_PX/rect.w,-rect.y*GRADIENT_PX/rect.h);
    const gradient=g.kind==='radial'?ctx.createRadialGradient(...g.args as [number,number,number,number,number,number]):ctx.createLinearGradient(...g.args as [number,number,number,number]);
    for(const stop of g.stops)gradient.addColorStop(stop.at,stop.color);
    ctx.fillStyle=gradient;ctx.fillRect(rect.x,rect.y,rect.w,rect.h);
    this.gradients.set(key,{canvas,stamp:frame});
    if(this.gradients.size>80)for(const [k,v] of [...this.gradients].sort((a,b)=>a[1].stamp-b[1].stamp).slice(0,16))if(v.stamp!==frame){this.gradients.delete(k);this.onEvict?.(v.canvas);}
    return canvas;
  }
}
export class NativePaintBatch{
  static failures:Record<string,number>={};
  private readonly container:Phaser.GameObjects.Container;
  private readonly slots:Slot[]=[];
  private cursor=0;
  private graphics?:Phaser.GameObjects.Graphics;
  private activeClip?:readonly Point[];
  frame=-1;
  constructor(private readonly scene:Phaser.Scene,private readonly atlas:NativeSpriteAtlas,private readonly resources:NativePaintResources){
    this.container=scene.add.container(0,0);
  }
  begin(frame:number,depth:number):void{
    this.frame=frame;this.cursor=0;this.graphics=undefined;this.activeClip=undefined;this.container.setDepth(depth).setVisible(true);
    for(const s of this.slots)s.node.setVisible(false);
  }
  static collect(paint:Painter,width:number,height:number):PaintCommand[]|undefined{
    // All battle painters use world coordinates. Phaser owns the camera.
    const context=new GpuPaintContext(undefined,width,height);
    try{paint(context.asCanvas());return context.commands;}
    catch(error){if(error instanceof UnsupportedPaint){this.failures[error.message]=(this.failures[error.message]??0)+1;return undefined;}throw error;}
  }
  private slot(kind:'graphics'|'image'):Slot{
    const index=this.cursor++;let slot=this.slots[index];
    if(slot?.kind!==kind){if(slot)this.destroySlot(slot);
      const node=kind==='graphics'?this.scene.add.graphics():this.scene.add.image(0,0,'__WHITE');
      slot={kind,node};this.slots[index]=slot;this.container.addAt(node,index);
    }
        if(this.activeClip){
      if(!slot.shape){slot.shape=this.scene.make.graphics({x:0,y:0},false);slot.mask=slot.shape.createGeometryMask();}
      slot.shape.clear().fillStyle(0xffffff,1).fillPoints(this.activeClip as Point[],true);
      slot.node.setMask(slot.mask!);
    }else slot.node.clearMask(false);
    slot.node.setVisible(true);return slot;
  }
  private vector():Phaser.GameObjects.Graphics{
    if(!this.graphics){this.graphics=this.slot('graphics').node as Phaser.GameObjects.Graphics;this.graphics.clear();}
    return this.graphics;
  }
  private image():Phaser.GameObjects.Image{
    this.graphics=undefined;return this.slot('image').node as Phaser.GameObjects.Image;
  }
  append(commands:readonly PaintCommand[]):void{
    for(const cmd of commands){
      if(cmd.clip!==this.activeClip){this.activeClip=cmd.clip;this.graphics=undefined;}
      if(cmd.kind==='fill'){this.vector().fillStyle(cmd.color,cmd.alpha).fillPoints(cmd.points,true);}
      else if(cmd.kind==='stroke'){this.vector().lineStyle(cmd.width,cmd.color,cmd.alpha).strokePoints(cmd.points,cmd.closed,cmd.closed);}
      else{
        if(cmd.kind==='image')this.atlas.drawRaw(this.image(),cmd.source,cmd.crop,cmd.x,cmd.y,cmd.w,cmd.h,cmd.alpha,cmd.angle,this.frame);
        else if(cmd.kind==='gradient')this.atlas.drawRaw(this.image(),this.resources.gradient(cmd.gradient,cmd.rect,this.frame),undefined,cmd.x,cmd.y,cmd.w,cmd.h,cmd.alpha,cmd.angle,this.frame);
        else if(cmd.kind==='text'){
          const density=Math.max(1,Math.ceil(this.scene.cameras.main.zoom*Math.max(cmd.w,cmd.h))),t=this.resources.texts.get(cmd,density,this.frame);
          const x=t.left*cmd.w,y=t.top*cmd.h,c=Math.cos(cmd.angle),s=Math.sin(cmd.angle);
          this.atlas.drawRaw(this.image(),t.canvas,undefined,cmd.x+x*c-y*s,cmd.y+x*s+y*c,t.width*cmd.w,t.height*cmd.h,cmd.alpha,cmd.angle,this.frame);
        }
      }
    }
  }
  hide():void{this.container.setVisible(false);}
  private destroySlot(slot:Slot):void{slot.node.clearMask(false);slot.node.destroy();slot.mask?.destroy();slot.shape?.destroy();}
  destroy():void{for(const slot of this.slots)this.destroySlot(slot);this.container.destroy(true);this.slots.length=0;}
}
