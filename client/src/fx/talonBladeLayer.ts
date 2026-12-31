import type Phaser from 'phaser';
import type {SnapshotProjectile,SnapshotZone} from '../protocol';
import {isVisibleFx,type FxBounds} from './fxPresets';
import {safeFxDt} from './fxTiming';
import {rendererTextureLimit,fitsTexture} from '../textureCapability';
import {getTalonBladeArt,loadTalonBladeArt,TALON_BLADE_CELL,TALON_BLADE_FRAMES,TALON_BLADE_KEY,
  talonBladePose,talonParkedBladePose,type TalonBladePose} from '../talonEffects';

type Slot={node:Phaser.GameObjects.Image};
const MAX_BLADES=192;
// The blades remain visible above actors and below native nameplates.
const BLADE_DEPTH=10000.45;
/** Dedicated bounded native pool for physical moving/parked knives. It only
 * consumes delayed visible render positions and public authoritative zones. */
export class TalonBladeLayer{
  private readonly live=new Map<string,Slot>();
  private readonly pool:Phaser.GameObjects.Image[]=[];
  private ready=false;
  private pending=false;
  private destroyed=false;
  private retryAt=0;
  private clock=0;
  private readonly supported:boolean;
  constructor(private readonly scene:Phaser.Scene){
    this.supported=fitsTexture(TALON_BLADE_CELL*2,TALON_BLADE_CELL,
      rendererTextureLimit(scene.game?.renderer as Phaser.Renderer.WebGL.WebGLRenderer|undefined));
    this.prepareLoadedArt();
  }
  prepareLoadedArt():void{if(getTalonBladeArt())this.ensureReady();}
  private ensureReady():void{
    if(this.destroyed||!this.supported||this.ready||this.pending||performance.now()<this.retryAt)return;
    const art=getTalonBladeArt();
    if(!art){
      this.pending=true;this.retryAt=performance.now()+5000;
      void loadTalonBladeArt().then(ok=>{
        this.pending=false;
        if(ok&&!this.destroyed){this.retryAt=0;this.ensureReady();}
      });
      return;
    }
    try{
      const texture=this.scene.textures.exists(TALON_BLADE_KEY)?
        this.scene.textures.get(TALON_BLADE_KEY):this.scene.textures.addImage(TALON_BLADE_KEY,art);
      if(!texture)return;
      for(const [name,[x,y]] of Object.entries(TALON_BLADE_FRAMES)){
        if(!texture.has(name))texture.add(name,0,x,y,TALON_BLADE_CELL,TALON_BLADE_CELL);
      }
      this.ready=true;
    }catch(error){this.retryAt=performance.now()+5000;console.warn('Talon blade atlas unavailable; using Canvas fallback.',error);}
  }
  hasProjectile(id:string){return this.live.has('p:'+id);}
  hasZone(id:string){return this.live.has('z:'+id);}
  get count(){return this.live.size;}
  get spinClock(){return this.clock;}
  private show(id:string,pose:TalonBladePose):void{
    let slot=this.live.get(id);
    if(!slot){
      if(this.live.size>=MAX_BLADES)return;
      const node=this.pool.pop()??this.scene.add.image(0,0,TALON_BLADE_KEY).setDepth(BLADE_DEPTH);
      slot={node};this.live.set(id,slot);
    }
    if(slot.node.frame.name!==pose.frame)slot.node.setTexture(TALON_BLADE_KEY,pose.frame);
    slot.node.setOrigin(.5,.5).setPosition(pose.x,pose.y).setRotation(pose.angle)
      .setDisplaySize(pose.size,pose.size).setAlpha(1).setVisible(true);
  }
  private release(id:string,slot:Slot){
    slot.node.setVisible(false);this.pool.push(slot.node);this.live.delete(id);
  }
  update(dt:number,bounds:FxBounds,projectiles:readonly SnapshotProjectile[],zones:readonly SnapshotZone[]):void{
    this.clock+=safeFxDt(dt);
    if(!getTalonBladeArt()&&!projectiles.some(p=>p.visual?.startsWith('talon_'))&&!zones.some(z=>z.visual?.startsWith('talon_')))return;
    this.ensureReady();if(!this.ready)return;
    const poses=new Map<string,TalonBladePose>();
    for(const p of projectiles){
      const id='p:'+p.id,pose=talonBladePose(p,this.clock);
      if(pose&&isVisibleFx(pose,bounds,pose.size))poses.set(id,pose);
    }
    for(const z of zones){
      const pose=talonParkedBladePose(z,this.clock);
      if(pose&&isVisibleFx(pose,bounds,pose.size))poses.set('z:'+z.id,pose);
    }
    for(const [id,slot] of this.live)if(!poses.has(id))this.release(id,slot);
    for(const [id,pose] of poses)this.show(id,pose);
  }
  reset(){for(const [id,slot] of this.live)this.release(id,slot);this.clock=0;}
  destroy(){
    this.destroyed=true;this.reset();for(const node of this.pool)node.destroy();
    this.pool.length=0;this.ready=false;
    if(this.scene.textures.exists(TALON_BLADE_KEY))this.scene.textures.remove(TALON_BLADE_KEY);
  }
}
