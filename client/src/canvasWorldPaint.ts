import Phaser from 'phaser';
import type {Painter} from './battleLayers';

class CanvasWorldNode extends Phaser.GameObjects.Extern {
  painters:Painter[]=[];
  stamp=-1;
  constructor(scene:Phaser.Scene,private readonly transform:()=>[number,number,number]){
    super(scene);scene.add.existing(this);
  }
  renderCanvas(renderer:Phaser.Renderer.Canvas.CanvasRenderer):void{
    const ctx=renderer.currentContext,[scale,x,y]=this.transform();
    ctx.save();ctx.setTransform(scale,0,0,scale,-x*scale,-y*scale);ctx.imageSmoothingEnabled=false;
    try{for(const paint of this.painters){ctx.save();try{paint(ctx);}finally{ctx.restore();}}}finally{ctx.restore();}
  }
}

/** CPU compatibility backend: skip recording primitives only to replay them
 * into Canvas. Map, sprites' source data, HUD, camera and scene stay shared. */
export class CanvasWorldPaint{
  private readonly nodes=new Map<string,CanvasWorldNode>();
  private matrix:[number,number,number]=[1,0,0];
  private frame=0;
  constructor(private readonly scene:Phaser.Scene){}
  begin(x:number,y:number,scale:number,frame:number):void{this.matrix=[scale,x,y];this.frame=frame;}
  add(key:string,depth:number,paint:Painter):void{
    let node=this.nodes.get(key);
    if(!node){node=new CanvasWorldNode(this.scene,()=>this.matrix);this.nodes.set(key,node);}
    if(node.stamp!==this.frame){node.painters.length=0;node.stamp=this.frame;}
    if(node.depth!==depth)node.setDepth(depth);node.setVisible(true);node.painters.push(paint);
  }
  finish():void{for(const [id,node] of this.nodes)if(node.stamp!==this.frame){
    node.setVisible(false);node.painters.length=0;
    if(this.frame-node.stamp>120){node.destroy();this.nodes.delete(id);}
  }}
  destroy():void{for(const n of this.nodes.values())n.destroy();this.nodes.clear();}
}
