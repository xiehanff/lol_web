import Phaser from 'phaser';
import type {BattleSprite} from './battleSprite';
type Entry={texture:Phaser.Textures.Texture;frame:number;usedAt:number;bytes:number};
const MAX_GPU_BYTES=256*1024*1024;
const IDLE_MS=15000;
/** Static atlas sources upload once. Per-frame pose switches are GPU frame
 * selections; no CanvasTexture or pixel readback for a hero's sprite. */
export class NativeSpriteAtlas{
  private readonly entries=new Map<CanvasImageSource,Entry>();
  private serial=0;
  private bytes=0;
  private nextSweep=0;
  constructor(private readonly scene:Phaser.Scene){}
  draw(node:Phaser.GameObjects.Image,sprite:BattleSprite,x:number,y:number,w:number,h:number,alpha:number,frame:number):void{
    let item=this.entries.get(sprite.image);
    if(!item){
      const texture=this.scene.textures.addImage('native-hero:'+this.serial++,sprite.image as unknown as HTMLImageElement)!;
      texture.setFilter(Phaser.Textures.FilterMode.LINEAR);
      item=this.remember(sprite.image,texture,frame);
    }
    item.frame=frame;item.usedAt=performance.now();
    const source=sprite.source;
    let pose='__BASE';
    if(source){pose=[source.x,source.y,source.size].join(':');
      if(!item.texture.has(pose))item.texture.add(pose,0,source.x,source.y,source.size,source.size);
    }
    if(node.texture.key!==item.texture.key||node.frame.name!==pose)node.setTexture(item.texture.key,pose);
    if(sprite.deathAngle!==undefined){
      node.setOrigin(.5,.5).setPosition(x+w*.5,y+h*(sprite.deathAnchor??.64)).setDisplaySize(w,h).setRotation(sprite.deathAngle);
    }else{
      node.setOrigin(0).setPosition(x,y+h*(sprite.offsetY??0)).setDisplaySize(w,h*(sprite.heightRatio??1)).setRotation(0);
    }
    node.setAlpha(alpha).setVisible(true);
  }
  drawRaw(node:Phaser.GameObjects.Image,source:CanvasImageSource,crop:{x:number;y:number;w:number;h:number}|undefined,x:number,y:number,w:number,h:number,alpha:number,angle:number,frame:number):void{
    let item=this.entries.get(source);
    if(!item){
      const texture=this.scene.textures.addImage('native-hero:'+this.serial++,source as unknown as HTMLImageElement)!;
      texture.setFilter(Phaser.Textures.FilterMode.LINEAR);
      item=this.remember(source,texture,frame);
    }
    item.frame=frame;item.usedAt=performance.now();
    let pose='__BASE';
    if(crop){pose=[crop.x,crop.y,crop.w,crop.h].join(':');if(!item.texture.has(pose))item.texture.add(pose,0,crop.x,crop.y,crop.w,crop.h);}
    if(node.texture.key!==item.texture.key||node.frame.name!==pose)node.setTexture(item.texture.key,pose);
    node.setOrigin(0).setPosition(x,y).setDisplaySize(w,h).setRotation(angle).setAlpha(alpha).setVisible(true);
  }
  private remember(source:CanvasImageSource,texture:Phaser.Textures.Texture,frame:number):Entry{
    const pixels=source as HTMLImageElement;
    const bytes=(pixels.naturalWidth||pixels.width)*(pixels.naturalHeight||pixels.height)*4;
    const item={texture,frame,usedAt:performance.now(),bytes};
    this.bytes+=bytes;this.entries.set(source,item);return item;
  }
  private evict(source:CanvasImageSource,item:Entry):void{
    this.scene.textures.remove(item.texture.key);this.entries.delete(source);this.bytes-=item.bytes;
  }
  sweep(frame:number):void{
    const now=performance.now();
    if(now<this.nextSweep&&this.bytes<=MAX_GPU_BYTES)return;
    this.nextSweep=now+500;
    // Wall clock, not render frame count: high-FPS users must not churn the cache.
    for(const [source,entry] of this.entries)if(now-entry.usedAt>IDLE_MS)this.evict(source,entry);
    if(this.bytes>MAX_GPU_BYTES)for(const [source,entry] of [...this.entries].sort((a,b)=>a[1].usedAt-b[1].usedAt)){
      if(this.bytes<=MAX_GPU_BYTES)break;
      if(entry.frame!==frame)this.evict(source,entry);
    }
  }
  clear():void{for(const [source,entry] of this.entries)this.evict(source,entry);}
}