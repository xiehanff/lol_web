import Phaser from 'phaser';
import type {TerrainSprite} from './mapTiles';

/** GPU textures are shared by source image, not by position or visible tile.
 * Only the small static source is uploaded; the camera draws all visible
 * instances natively without re-rasterizing the viewport. */
export class WebGLTerrain{
  private readonly textures=new Map<string|CanvasImageSource,{source:CanvasImageSource;texture:Phaser.Textures.Texture}>();
  private readonly images=new Map<string,Phaser.GameObjects.Image>();
  private next=0;
  private readonly inactive=new Set<string>();
  constructor(private readonly scene:Phaser.Scene){}
  draw(sprites:readonly TerrainSprite[]):void{
    const seen=new Set<string>();
    for(const s of sprites){
      seen.add(s.key);this.inactive.delete(s.key);
      const source=s.source;
      let node=this.images.get(s.key);
      if(!source){
        if(node){node.setVisible(false);}
        continue;
      }
      const key=s.sourceKey??source,old=this.textures.get(key);
      if(old&&old.source!==source){
        // Bitmap promotion is a replacement of the same logical band. Drop
        // both visible and pooled nodes referring to the obsolete texture.
        for(const [id,image] of this.images)if(image.texture.key===old.texture.key){image.destroy();this.images.delete(id);this.inactive.delete(id);}
        this.scene.textures.remove(old.texture.key);this.textures.delete(key);node=this.images.get(s.key);
      }
      let texture=this.textures.get(key)?.texture;
      if(!texture){
        // Phaser TextureSource supports ImageBitmap and canvas at runtime.
        texture=this.scene.textures.addImage('terrain-gpu:'+this.next++,source as unknown as HTMLImageElement)!;
        this.textures.set(key,{source,texture});
      }
      let frame='__BASE';
      if(s.sourceWidth&&s.sourceWidth<source.width){
        const width=Math.max(1,Math.round(s.sourceWidth));frame='clip:'+width;
        if(!texture.has(frame))texture.add(frame,0,0,0,width,source.height);
      }
      if(!node){node=this.scene.add.image(s.x,s.y,texture.key,frame).setOrigin(0).setDepth(s.kind==='rail'?-9998:s.kind==='mark'?-9999:-10000);this.images.set(s.key,node);}
      else if(node.texture.key!==texture.key||node.frame.name!==frame)node.setTexture(texture.key,frame);
      node.setPosition(s.x,s.y).setDisplaySize(s.width,s.height).setVisible(true);
    }
    for(const [key,node] of this.images)if(!seen.has(key)){
      node.setVisible(false);this.inactive.add(key);
    }
    // Keep at most 32 invisible nodes, in insertion order (oldest first).
    while(this.inactive.size>32){
      const key=this.inactive.values().next().value!;
      this.images.get(key)?.destroy();this.images.delete(key);this.inactive.delete(key);
    }
  }
  clear():void{
    for(const node of this.images.values())node.destroy();
    this.images.clear();this.inactive.clear();
    for(const {texture} of this.textures.values())this.scene.textures.remove(texture.key);
    this.textures.clear();
  }
}
