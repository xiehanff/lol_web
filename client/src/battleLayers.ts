import Phaser from 'phaser';

interface Surface {
  texture:Phaser.Textures.CanvasTexture;
  image:Phaser.GameObjects.Image;
  width:number;
  height:number;
}

// Phaser owns texture lifetime, depth ordering, the actual display list, and
// camera transforms. The existing pixel-art painters supply the textures.
export class BattleLayers {
  private readonly actors=new Map<string,Surface>();
  private readonly seen=new Set<string>();
  readonly ground:Surface;
  readonly foreground:Surface;
  private mapImage:Phaser.GameObjects.Image|null=null;
  private mapCanvas:HTMLCanvasElement|null=null;
  constructor(private readonly scene:Phaser.Scene,private readonly density=1){
    this.ground=this.make('battle-ground',1,1,-1000);
    this.foreground=this.make('battle-foreground',1,1,10000);
  }
  private make(key:string,w:number,h:number,depth:number):Surface{
    const texture=this.scene.textures.createCanvas(key,w,h)!;
    const image=this.scene.add.image(0,0,key).setOrigin(0,0).setDepth(depth);
    return{texture,image,width:w,height:h};
  }
  setMap(canvas:HTMLCanvasElement,width:number,height:number):void{
    if(this.mapCanvas===canvas)return;
    if(this.mapImage){this.mapImage.destroy();this.scene.textures.remove('battle-map');}
    this.mapCanvas=canvas;
    this.scene.textures.addCanvas('battle-map',canvas);
    this.mapImage=this.scene.add.image(0,0,'battle-map').setOrigin(0,0).setDisplaySize(width,height).setDepth(-10000);
  }
  begin(x:number,y:number,w:number,h:number,zoom:number):void{
    this.seen.clear();
    for(const s of [this.ground,this.foreground]){
      const density=s===this.foreground?this.density:1;
      const rw=Math.round(w*density),rh=Math.round(h*density);
      if(s.width!==rw||s.height!==rh){
        s.texture.setSize(rw,rh);s.width=rw;s.height=rh;
      }
      s.image.setPosition(x,y).setDisplaySize(w/zoom,h/zoom);
      const ctx=s.texture.context;
      ctx.setTransform(1,0,0,1,0,0);ctx.clearRect(0,0,rw,rh);
      ctx.setTransform(density,0,0,density,0,0);ctx.imageSmoothingEnabled=false;
    }
  }
  actor(id:string,x:number,y:number,width:number,height:number,foot:number,paint:(ctx:CanvasRenderingContext2D)=>void,smooth=false):void{
    this.seen.add(id);
    const key='battle-actor:'+id;
    const density=smooth?this.density:1,rw=Math.round(width*density),rh=Math.round(height*density);
    let s=this.actors.get(id);
    if(s&&(s.width!==rw||s.height!==rh)){
      s.image.destroy();this.scene.textures.remove(key);this.actors.delete(id);s=undefined;
    }
    if(!s){s=this.make(key,rw,rh,y);s.texture.setFilter(smooth?Phaser.Textures.FilterMode.LINEAR:Phaser.Textures.FilterMode.NEAREST);this.actors.set(id,s);}
    s.image.setPosition(x-width/2,y-foot).setDisplaySize(width,height).setDepth(y).setVisible(true);
    const ctx=s.texture.context;
    ctx.setTransform(1,0,0,1,0,0);ctx.clearRect(0,0,rw,rh);ctx.setTransform(density,0,0,density,0,0);ctx.imageSmoothingEnabled=false;
    ctx.translate(width/2-x,foot-y);
    paint(ctx);
    ctx.setTransform(1,0,0,1,0,0);
  }
  finish():void{
    for(const [id,s] of this.actors){
      if(!this.seen.has(id)){s.image.destroy();this.scene.textures.remove('battle-actor:'+id);this.actors.delete(id);}
    }
  }
}
