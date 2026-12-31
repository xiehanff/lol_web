import Phaser from 'phaser';
import type {Painter} from './battleLayers';
import type {TerrainSprite} from './mapTiles';
import type {WorldViewport} from './worldViewport';
import {WebGLTerrain} from './webglTerrain';
import {NativeSpriteAtlas} from './nativeSpriteAtlas';
import {DirtyCanvas} from './dirtyCanvas';
import {PhaserMinimap} from './phaserMinimap';
import {CanvasWorldPaint} from './canvasWorldPaint';
import type {GameRenderer} from './renderer';
import {WebGLNameplates,type NativeNameplateRequest} from './webglNameplates';
import {NativePaintBatch,NativePaintResources} from './nativePaintBatch';


type Matrix={scale:number;x:number;y:number};
type Surface={raster:DirtyCanvas;upload?:HTMLCanvasElement;texture?:Phaser.Textures.Texture;node:Phaser.GameObjects.Image;frame:number;baseX:number;baseY:number;scale:number};
let serial=0;

/** One Phaser scene graph for both hardware WebGL and Canvas compatibility.
 * Existing complex authored effects use bounded local raster fallback only. */
export class PhaserBattleLayers{
  private readonly terrain:WebGLTerrain;
  private readonly atlas:NativeSpriteAtlas;
  private readonly nameplates:WebGLNameplates;
  private readonly minimap:PhaserMinimap;
  private readonly canvasPaint?:CanvasWorldPaint;
  private readonly bushes=new Map<string,Phaser.GameObjects.Image>();
  private readonly batches=new Map<string,NativePaintBatch>();
  private readonly resources?:NativePaintResources;
  private passRuns=new Map<string,{index:number;kind:string}>();
  private readonly snow:Phaser.GameObjects.Graphics;
  private readonly surfaces=new Map<string,Surface>();
  private frame=0;
  private profile={paintMs:0,uploadMs:0,bytes:0,uploads:0,tiles:0,actors:0,totalMs:0};
  private frameStarted=0;
  private originX=0;private originY=0;private zoom=1;private density=1;
  constructor(private readonly scene:Phaser.Scene){
    this.minimap=new PhaserMinimap(scene);this.terrain=new WebGLTerrain(scene);this.atlas=new NativeSpriteAtlas(scene);this.nameplates=new WebGLNameplates(scene,this.atlas);this.snow=scene.add.graphics().setDepth(9999);
    if(scene.game.renderer.type===Phaser.CANVAS)this.canvasPaint=new CanvasWorldPaint(scene);else this.resources=new NativePaintResources(canvas=>this.atlas.evictSource(canvas));
    scene.events.once('shutdown',()=>this.dispose());
  }
  begin(x:number,y:number,zoom:number,density:number,terrain?:readonly TerrainSprite[]):void{
    this.frameStarted=performance.now();this.profile={paintMs:0,uploadMs:0,bytes:0,uploads:0,tiles:0,actors:0,totalMs:0};this.snow.clear();this.frame++;this.passRuns.clear();this.nameplates.begin(this.frame);this.minimap.begin();this.originX=x;this.originY=y;this.zoom=zoom;this.density=density;
    this.canvasPaint?.begin(x,y,zoom*density,this.frame);
    if(terrain)this.terrain.draw(terrain);else this.terrain.clear();
  }
  private acquire(id:string,width:number,height:number,depth:number):Surface{
    let surface=this.surfaces.get(id);
    if(!surface){
      const node=this.scene.add.image(0,0,'__WHITE').setOrigin(0).setDepth(depth).setVisible(false);
      surface={raster:new DirtyCanvas(width,height),node,frame:-1,baseX:0,baseY:0,scale:1};this.surfaces.set(id,surface);
    }else surface.raster.resize(width,height);
    if(surface.frame!==this.frame){surface.raster.clear();surface.frame=this.frame;}
    surface.node.setDepth(depth);
    return surface;
  }
  private paint(surface:Surface,matrix:Matrix,painter:Painter):void{
    const started=performance.now(),ctx=surface.raster.ctx;
    ctx.save();ctx.setTransform(matrix.scale,0,0,matrix.scale,matrix.x,matrix.y);ctx.imageSmoothingEnabled=false;
    try{painter(ctx);}finally{ctx.restore();this.profile.paintMs+=performance.now()-started;}
  }
  private place(surface:Surface,x:number,y:number,scale:number):void{
    surface.baseX=x;surface.baseY=y;surface.scale=scale;
  }
  private upload(surface:Surface):void{
    const started=performance.now(),b=surface.raster.bounds;
    if(!b){surface.node.setVisible(false);return;}
    const width=b.right-b.left,height=b.bottom-b.top;
    // Bucket allocations prevent texture churn as animation bounds move by one pixel.
    const bucket=(n:number,old=0)=>old>=n&&old-n<128?old:Math.max(32,Math.ceil(n/64)*64);
    const w=bucket(width,surface.upload?.width),h=bucket(height,surface.upload?.height);
    if(!surface.upload||surface.upload.width!==w||surface.upload.height!==h){
      if(surface.texture)this.scene.textures.remove(surface.texture.key);
      const canvas=document.createElement('canvas');canvas.width=w;canvas.height=h;canvas.getContext('2d',{willReadFrequently:true});
      surface.upload=canvas;surface.texture=this.scene.textures.addImage('battle-gpu:'+serial++,canvas as unknown as HTMLImageElement)!;
      surface.node.setTexture(surface.texture.key);
    }
    const upload=surface.upload,ctx=upload.getContext('2d')!;
    ctx.clearRect(0,0,w,h);ctx.drawImage(surface.raster.canvas,b.left,b.top,width,height,0,0,width,height);
    surface.texture!.source[0].update();this.profile.uploadMs+=performance.now()-started;this.profile.bytes+=w*h*4;this.profile.uploads++;
    const scale=surface.scale;
    surface.node.setPosition(surface.baseX+b.left/scale,surface.baseY+b.top/scale).setDisplaySize(w/scale,h/scale).setVisible(true);
  }
  private fallback(prefix:string,depth:number,paint:Painter,bounds?:readonly WorldViewport[]):void{
    const w=this.scene.scale.width,h=this.scene.scale.height,scale=this.zoom*this.density;
    const rects=bounds??[{left:this.originX,top:this.originY,right:this.originX+w/scale,bottom:this.originY+h/scale}];
    if(!rects.length)return;
    const x=Math.max(0,Math.floor((Math.min(...rects.map(r=>r.left))-this.originX)*scale));
    const y=Math.max(0,Math.floor((Math.min(...rects.map(r=>r.top))-this.originY)*scale));
    const right=Math.min(w,Math.ceil((Math.max(...rects.map(r=>r.right))-this.originX)*scale));
    const bottom=Math.min(h,Math.ceil((Math.max(...rects.map(r=>r.bottom))-this.originY)*scale));
    if(right<=x||bottom<=y)return;
    const surface=this.acquire(prefix,Math.ceil((right-x)/64)*64,Math.ceil((bottom-y)/64)*64,depth);
    this.profile.tiles++;
    this.place(surface,this.originX+x/scale,this.originY+y/scale,scale);
    this.paint(surface,{scale,x:-this.originX*scale-x,y:-this.originY*scale-y},paint);
  }
  private submit(prefix:string,depth:number,paint:Painter,bounds?:readonly WorldViewport[]):void{
    if(this.canvasPaint){this.canvasPaint.add(prefix,depth,paint);return;}
    const commands=NativePaintBatch.collect(paint,this.scene.scale.width,this.scene.scale.height);
    if(commands?.length===0)return;
    const kind=commands?'native':'raster';
    let run=this.passRuns.get(prefix);
    if(!run||run.kind!==kind||kind==="raster"){run={index:(run?.index??-1)+1,kind};this.passRuns.set(prefix,run);}
    const key=prefix+':'+run.index,orderedDepth=depth+run.index*.001;
    if(!commands){this.fallback(key,orderedDepth,paint,bounds);return;}
    let batch=this.batches.get(key);
    if(!batch){batch=new NativePaintBatch(this.scene,this.atlas,this.resources!);this.batches.set(key,batch);}
    if(batch.frame!==this.frame)batch.begin(this.frame,orderedDepth);
    batch.append(commands);
  }
  paintGround(paint:Painter,bounds?:readonly WorldViewport[]):void{this.submit('ground',-1000,paint,bounds);}
  paintForeground(paint:Painter,bounds?:readonly WorldViewport[]):void{this.submit('foreground',10000,paint,bounds);}
  paintOverlay(paint:Painter,bounds?:readonly WorldViewport[]):void{this.submit('overlay',11000,paint,bounds);}
  actor(id:string,y:number,paint:Painter,bounds:WorldViewport):void{
    this.profile.actors++;
    if(this.canvasPaint){this.canvasPaint.add('actor:'+id,y,paint);return;}
    const commands=NativePaintBatch.collect(paint,this.scene.scale.width,this.scene.scale.height);
    if(!commands){this.fallback('actor:'+id,y,paint,[bounds]);return;}
    const key='actor:'+id;let batch=this.batches.get(key);
    if(!batch){batch=new NativePaintBatch(this.scene,this.atlas,this.resources!);this.batches.set(key,batch);}
    batch.begin(this.frame,y);batch.append(commands);
  }
  drawMinimap(owner:GameRenderer):void{this.minimap.draw(owner);}
  nativeNameplate(request:NativeNameplateRequest):void{this.nameplates.draw(request);}
  nativeBushes(sprites:readonly {key:string;image:CanvasImageSource;x:number;y:number;width:number;height:number;alpha:number}[]):void{
    const seen=new Set<string>();for(const s of sprites){seen.add(s.key);let node=this.bushes.get(s.key);if(!node){node=this.scene.add.image(s.x,s.y,'__WHITE').setDepth(9997);this.bushes.set(s.key,node);}this.atlas.draw(node,{image:s.image,width:s.width,height:s.height},s.x,s.y,s.width,s.height,s.alpha,this.frame);}
    for(const [key,node] of this.bushes)if(!seen.has(key)){node.destroy();this.bushes.delete(key);}
  }
  nativeSnow(flakes:readonly {x:number;y:number;s:number;a:number}[]):void{for(const f of flakes){this.snow.fillStyle(0xe0f2fe,f.a);this.snow.fillRect(Math.round(f.x),Math.round(f.y),f.s,f.s);}}
  finish():void{
    for(const [key,batch] of this.batches)if(batch.frame!==this.frame){batch.hide();if(this.frame-batch.frame>120){batch.destroy();this.batches.delete(key);}}
    this.canvasPaint?.finish();this.minimap.finish();this.nameplates.finish();this.atlas.sweep(this.frame);
    for(const [key,surface] of this.surfaces){
      if(surface.frame===this.frame)this.upload(surface);
      else {
        surface.node.setVisible(false);
        if(this.frame-surface.frame>120){this.release(surface);this.surfaces.delete(key);}
      }
    }
    this.profile.totalMs=performance.now()-this.frameStarted;
    const sample=this.profile;const debug=window as unknown as {__webglMetrics?:Array<typeof sample>};
    Object.assign(window,{__webglFallbacks:NativePaintBatch.failures});
    const samples=debug.__webglMetrics??(debug.__webglMetrics=[]);samples.push(this.profile);if(samples.length>120)samples.shift();
  }
  private release(s:Surface):void{s.node.destroy();if(s.texture)this.scene.textures.remove(s.texture.key);}
  /** The lobby does not advance battle frames. Release nodes and their
   * texture references now, before high-detail atlas ImageBitmaps close. */
  reset():void{
    for(const s of this.surfaces.values())this.release(s);this.surfaces.clear();
    this.canvasPaint?.destroy();this.minimap.begin();this.minimap.finish();
    for(const b of this.bushes.values())b.destroy();this.bushes.clear();
    for(const batch of this.batches.values())batch.destroy();this.batches.clear();
    this.nameplates.reset();this.atlas.clear();this.resources?.clear();this.terrain.clear();this.snow.clear();
  }
  private dispose():void{this.reset();this.minimap.destroy();this.nameplates.destroy();this.snow.destroy();}
}
