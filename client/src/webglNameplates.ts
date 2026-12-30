import {championNameplateHeight} from './actorNameplates';
import Phaser from 'phaser';
import type {SnapshotPlayer,Team} from './protocol';
import type {NativeSpriteAtlas} from './nativeSpriteAtlas';
import {gpuRect,gpuUnitBar} from './webglPrimitives';
type Item={badge:Phaser.GameObjects.Image;level:Phaser.GameObjects.Text;frame:number;density:number};
export type NativeNameplateRequest={player:SnapshotPlayer;position:{x:number;y:number;z:number};localId:string|null;localTeam:Team;badge:{canvas:HTMLCanvasElement;width:number};density:number};

/** All world nameplate bars share one Graphics object. Identity/level glyphs
 * are immutable textures or update only when their content changes. */
export class WebGLNameplates{
  private readonly bars:Phaser.GameObjects.Graphics;
  private readonly items=new Map<string,Item>();
  private frame=0;
  constructor(private readonly scene:Phaser.Scene,private readonly atlas:NativeSpriteAtlas){
    this.bars=scene.add.graphics().setDepth(10001);
  }
  begin(frame:number):void{this.frame=frame;this.bars.clear();}
  draw(r:NativeNameplateRequest):void{
    const p=r.player,ip=r.position,baseX=Math.round(ip.x),baseY=Math.round(ip.y-championNameplateHeight(p)-ip.z);
    let item=this.items.get(p.id);
    if(!item){
      item={badge:this.scene.add.image(0,0,'__WHITE').setDepth(10002),level:this.scene.add.text(0,0,'',{fontFamily:'monospace',fontSize:'10px',fontStyle:'bold',color:'#fef08a',resolution:r.density}).setOrigin(.5).setDepth(10002),frame:this.frame,density:r.density};
      this.items.set(p.id,item);
    }
    item.frame=this.frame;
    const {canvas,width}=r.badge;
    this.atlas.draw(item.badge,{image:canvas,width,height:20},baseX-width/2,baseY-31,width,20,1,this.frame);
    const w=86,x=baseX-w/2+8,y=baseY-8,teamColor=p.team==='blue'?0x38bdf8:0xef4444;
    gpuRect(this.bars,'#0f172a',x-18,y-1,17,16);this.bars.lineStyle(1,teamColor).strokeRect(x-18,y-1,17,16);
    item.level.setPosition(x-9.5,y+7).setVisible(true);
    if(item.level.text!==String(p.level))item.level.setText(String(p.level));
    if(item.density!==r.density){item.density=r.density;item.level.setResolution(r.density);}
    gpuUnitBar(this.bars,x+w/2,y,p.hp,p.maxHp,p.shield,w,p.id===r.localId?'#10b981':p.team===r.localTeam?'#38bdf8':'#ef4444',true,p.magicShield);
    if(p.maxMp>0){
      gpuRect(this.bars,'#0f172a',x,y+11,w,4);
      gpuRect(this.bars,p.resourceType==='rage'?'#eb7354':p.resourceType==='energy'?'#eac054':'#3b82f6',x,y+11,Math.round(w*Math.max(0,Math.min(1,p.mp/p.maxMp))),4);
    }
  }
  finish():void{
    for(const [id,item] of this.items)if(item.frame!==this.frame){
      item.badge.setVisible(false);item.level.setVisible(false);
      if(this.frame-item.frame>120){item.badge.destroy();item.level.destroy();this.items.delete(id);}
    }
  }
  reset():void{this.bars.clear();for(const i of this.items.values()){i.badge.destroy();i.level.destroy();}this.items.clear();}
  destroy():void{this.reset();this.bars.destroy();}
}
