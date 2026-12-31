import Phaser from 'phaser';
import {setHeroDetailTextureLimit} from './heroDetailAtlas';
import {rendererTextureLimit,textureUploadPlan,type TextureRect} from './textureCapability';
import type {BattleSprite} from './battleSprite';
type Entry={texture:Phaser.Textures.Texture;frame:number;usedAt:number;bytes:number};
const MAX_GPU_BYTES=256*1024*1024;
const IDLE_MS=15000;
/** Static atlas sources upload once. Per-frame pose switches are GPU frame
 * selections; no CanvasTexture or pixel readback for a hero's sprite. */
export class NativeSpriteAtlas{
  private readonly entries=new Map<CanvasImageSource,Map<string,Entry>>();
  private readonly limit:number;
  private serial=0;
  private bytes=0;
  private nextSweep=0;
  constructor(private readonly scene:Phaser.Scene){
    this.limit=rendererTextureLimit(scene.game.renderer as Phaser.Renderer.WebGL.WebGLRenderer);
    setHeroDetailTextureLimit(this.limit);
  }
  draw(node:Phaser.GameObjects.Image,sprite:BattleSprite,x:number,y:number,w:number,h:number,alpha:number,frame:number):void{
    const crop=sprite.source&&{x:sprite.source.x,y:sprite.source.y,w:sprite.source.size,h:sprite.source.size};
    const {item,pose}=this.upload(sprite.image,crop,frame);
    if(node.texture.key!==item.texture.key||node.frame.name!==pose)node.setTexture(item.texture.key,pose);
    if(sprite.deathAngle!==undefined){
      node.setOrigin(.5,.5).setPosition(x+w*.5,y+h*(sprite.deathAnchor??.64)).setDisplaySize(w,h).setRotation(sprite.deathAngle);
    }else{
      node.setOrigin(0).setPosition(x,y+h*(sprite.offsetY??0)).setDisplaySize(w,h*(sprite.heightRatio??1)).setRotation(0);
    }
    node.setAlpha(alpha).setVisible(true);
  }
  drawRaw(node:Phaser.GameObjects.Image,source:CanvasImageSource,crop:{x:number;y:number;w:number;h:number}|undefined,x:number,y:number,w:number,h:number,alpha:number,angle:number,frame:number):void{
    const {item,pose}=this.upload(source,crop,frame);
    if(node.texture.key!==item.texture.key||node.frame.name!==pose)node.setTexture(item.texture.key,pose);
    node.setOrigin(0).setPosition(x,y).setDisplaySize(w,h).setRotation(angle).setAlpha(alpha).setVisible(true);
  }
  /** Full textures only when the actual GPU accepts their dimensions.
   * Oversized atlases upload the requested crop once, not each render frame. */
  private upload(source:CanvasImageSource,crop:TextureRect|undefined,frame:number):{item:Entry;pose:string}{
    const pixels=source as HTMLImageElement,width=pixels.naturalWidth||pixels.width,height=pixels.naturalHeight||pixels.height;
    const plan=textureUploadPlan(width,height,this.limit,crop);
    let group=this.entries.get(source);if(!group){group=new Map();this.entries.set(source,group);}
    let item=group.get(plan.key);
    if(!item){
      let upload=source;
      if(plan.rect){
        const r=plan.rect,canvas=document.createElement('canvas');canvas.width=plan.width;canvas.height=plan.height;
        const ctx=canvas.getContext('2d')!;ctx.imageSmoothingEnabled=true;ctx.imageSmoothingQuality='high';
        ctx.drawImage(source,r.x,r.y,r.w,r.h,0,0,plan.width,plan.height);upload=canvas;
      }
      const texture=this.scene.textures.addImage('native-hero:'+this.serial++,upload as unknown as HTMLImageElement)!;
      texture.setFilter(Phaser.Textures.FilterMode.LINEAR);
      const bytes=plan.width*plan.height*4;
      item={texture,frame,usedAt:performance.now(),bytes};
      this.bytes+=bytes;group.set(plan.key,item);
    }
    item.frame=frame;item.usedAt=performance.now();
    let pose='__BASE';
    if(!plan.rect&&crop){pose=[crop.x,crop.y,crop.w,crop.h].join(':');if(!item.texture.has(pose))item.texture.add(pose,0,crop.x,crop.y,crop.w,crop.h);}
    return{item,pose};
  }
  private evict(source:CanvasImageSource,key:string,item:Entry):void{
    this.scene.textures.remove(item.texture.key);
    const group=this.entries.get(source);group?.delete(key);if(!group?.size)this.entries.delete(source);
    this.bytes-=item.bytes;
  }
  private allEntries():[CanvasImageSource,string,Entry][]{
    return [...this.entries].flatMap(([source,group])=>[...group].map<[CanvasImageSource,string,Entry]>(([key,entry])=>[source,key,entry]));
  }
  evictSource(source:CanvasImageSource):void{
    const group=this.entries.get(source);
    if(!group)return;
    for(const [key,item] of [...group])this.evict(source,key,item);
  }
  sweep(frame:number):void{
    const now=performance.now();
    if(now<this.nextSweep&&this.bytes<=MAX_GPU_BYTES)return;
    this.nextSweep=now+500;
    // Idle eviction applies only to transient canvases (gradients/glyphs/badges).
    // Persistent HTMLImageElement/ImageBitmap hero & unit atlases remain resident
    // until memory pressure (MAX_GPU_BYTES LRU) or battle reset.
    for(const [source,key,entry] of this.allEntries()){
      if(source instanceof HTMLCanvasElement&&now-entry.usedAt>IDLE_MS)this.evict(source,key,entry);
    }
    if(this.bytes>MAX_GPU_BYTES)for(const [source,key,entry] of this.allEntries().sort((a,b)=>a[2].usedAt-b[2].usedAt)){
      if(this.bytes<=MAX_GPU_BYTES)break;
      if(entry.frame!==frame)this.evict(source,key,entry);
    }
  }
  clear():void{for(const [source,key,entry] of this.allEntries())this.evict(source,key,entry);}
}