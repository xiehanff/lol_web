import type Phaser from 'phaser';
import type {SnapshotProjectile,SnapshotZone,VfxEvent} from '../protocol';
import {isVisibleFx,type FxBounds,type FxQuality} from './fxPresets';
import {eventPixelCues,zonePixelCue,projectilePixelCue,pixelDirection,replacesLegacyBurst,type PixelCue} from './pixelEffectRules';
import {rendererTextureLimit,fitsTexture} from '../textureCapability';
import {safeFxDt} from './fxTiming';
import source from './pixelEffectAtlas.json';

// Keep transient effects below native blood bars (10001) and labels (10002).
// Ground cues belong above terrain/ground paint, below actors and bushes.
export const PIXEL_EFFECT_DEPTH={ground:-999,foreground:10000.5} as const;
const KEY='eight-way-pixel-vfx:'+source.revision,BUDGET={low:16,medium:32,high:48} as const;
type Slot={node:Phaser.GameObjects.Image;cue:PixelCue;age:number;frame:string|null};
type Frame=[string,number,number]|null;
type Meta={fps:number;loop:boolean;cell:number;rows:Frame[][]};
const assets=source.effects as unknown as Record<string,Meta>;
let image:HTMLImageElement|undefined,loading:Promise<boolean>|undefined;
/** Decode one atlas before the game scene, never on a cast/render frame. */
export function loadPixelEffectArt():Promise<boolean>{
  if(image)return Promise.resolve(true);
  if(loading)return loading;
  loading=new Promise<boolean>(resolve=>{
    const im=new Image();let done=false;
    const finish=(ok:boolean)=>{if(done)return;done=true;clearTimeout(timer);im.onload=im.onerror=null;if(ok)image=im;resolve(ok);};
    const timer=setTimeout(()=>{finish(false);im.removeAttribute?.('src');},8000);
    im.onload=()=>finish(im.naturalWidth===source.width&&im.naturalHeight===source.height);
    im.onerror=()=>finish(false);im.src='/art/pixel-vfx/atlas.png?rev='+source.revision;
  }).then(ok=>{if(!ok)loading=undefined;return ok;});
  return loading;
}
/** Retains only active sprites and a bounded reusable pool. No effect loops
 * can prolong a real projectile beyond delayed authority playback. */
export class PixelEffectLayer{
  private readonly pool:Phaser.GameObjects.Image[]=[];
  private readonly bursts:Slot[]=[];
  private readonly flights=new Map<string,Slot>();
  private readonly seenZones=new Set<string>();
  private readonly shown=new Set<string>();
  private readonly replaced=new Map<number,number>();
  private readonly bakedZones=new Set<string>();
  private clock=0;
  private ready=false;
  private quality:FxQuality='medium';
  private destroyed=false;
  private pending=false;
  private nextRetry=0;
  private readonly supported:boolean;
  constructor(private readonly scene:Phaser.Scene){
    this.supported=fitsTexture(source.width,source.height,rendererTextureLimit(scene.game?.renderer as Phaser.Renderer.WebGL.WebGLRenderer|undefined));
    this.ensureReady();
  }
  private ensureReady():void{
    if(this.destroyed||!this.supported||this.ready||this.pending||performance.now()<this.nextRetry)return;
    this.nextRetry=performance.now()+5000;
    if(!image){
      this.pending=true;
      void loadPixelEffectArt().then(ok=>{this.pending=false;if(ok&&!this.destroyed){this.nextRetry=0;this.ensureReady();}});
      return;
    }
    try{
      if(!this.scene.textures.exists(KEY))this.scene.textures.addAtlas(KEY,image,source.atlas);
      this.ready=this.scene.textures.exists(KEY);
    }catch(error){console.warn('Pixel VFX atlas unavailable; retaining original effects.',error);}
  }
  get count(){return this.bursts.length+this.flights.size;}
  hasProjectile(id:string){return this.shown.has(id);}
  hasEvent(id:number|undefined){return id!==undefined&&this.replaced.has(id);}
  hasZone(id:string){return this.bakedZones.has(id);}
  setQuality(q:FxQuality){this.reset();this.quality=q;}
  private acquire(cue:PixelCue):Slot|undefined{
    if(!this.ready||!assets[cue.effect]||this.count>=BUDGET[this.quality])return;
    const node=this.pool.pop()??this.scene.add.image(0,0,KEY);
    node.setDepth(cue.ground?PIXEL_EFFECT_DEPTH.ground:PIXEL_EFFECT_DEPTH.foreground);
    return{node,cue,age:0,frame:null};
  }
  private release(s:Slot){s.node.setVisible(false);this.pool.push(s.node);}
  private draw(s:Slot):boolean{
    const c=s.cue,m=assets[c.effect];
    if(!m){s.node.setVisible(false);return false;}
    const d=pixelDirection(c.angle,m.rows.length),row=m.rows[d.row];
    const index=Math.floor(s.age*m.fps),f=row[m.loop?index%row.length:Math.min(index,row.length-1)];
    if(!f){s.node.setVisible(false);return false;}
    if(s.frame!==f[0]){s.node.setTexture(KEY,f[0]).setOrigin(f[1],f[2]);s.frame=f[0];}
    s.node.setPosition(c.x,c.y).setRotation(d.rotation).setScale(c.size/m.cell).setAlpha(c.alpha).setVisible(true);
    return true;
  }
  private burst(c:PixelCue,b:FxBounds):boolean{
    if(!isVisibleFx(c,b,c.size))return false;
    const s=this.acquire(c);if(!s)return false;
    this.bursts.push(s);this.draw(s);return true;
  }
  emit(e:VfxEvent,b:FxBounds):boolean{
    // Do not hide the original burst if a multi-cue replacement only fits
    // partially. Reserve all visible unique cues before mutating the pool.
    const visible=eventPixelCues(e).filter(c=>isVisibleFx(c,b,c.size));
    if(!this.ready||!visible.length)return false;
    const matching=(c:PixelCue)=>this.bursts.find(s=>s.age<.06&&s.cue.effect===c.effect&&s.cue.x===c.x&&s.cue.y===c.y&&s.cue.angle===c.angle&&s.cue.ground===c.ground);
    const unique=visible.filter((c,i)=>!matching(c)&&!visible.slice(0,i).some(p=>p.effect===c.effect&&p.x===c.x&&p.y===c.y&&p.angle===c.angle&&p.ground===c.ground));
    if(replacesLegacyBurst(e)&&(!unique.every(c=>assets[c.effect])||this.count+unique.length>BUDGET[this.quality]))return false;
    let all=true;
    for(const c of visible){
      const same=matching(c);
      if(same){same.cue.size=Math.max(same.cue.size,c.size);continue;}
      if(!this.burst(c,b))all=false;
    }
    if(all&&replacesLegacyBurst(e))this.replaced.set(e.id,this.clock+2);
    return all;
  }
  update(dt:number,b:FxBounds,projectiles:SnapshotProjectile[],zones:SnapshotZone[]){
    this.shown.clear();this.ensureReady();if(!this.ready)return;
    dt=safeFxDt(dt);
    this.clock+=dt;for(const [id,end] of this.replaced)if(end<=this.clock)this.replaced.delete(id);
    // Flight slots take priority over new decorative bursts; never fake old shots.
    const live=new Set<string>();
    for(const p of projectiles){const c=projectilePixelCue(p);if(c&&isVisibleFx(c,b,c.size))live.add(p.id);}
    for(const [id,s] of this.flights)if(!live.has(id)){this.release(s);this.flights.delete(id);}
    for(const p of projectiles){
      if(!live.has(p.id))continue;
      const c=projectilePixelCue(p)!;
      let s=this.flights.get(p.id);
      if(!s){s=this.acquire(c);if(!s)continue;this.flights.set(p.id,s);}
      else{s.age+=dt;s.cue=c;}
      if(this.draw(s))this.shown.add(p.id);
    }
    for(let i=this.bursts.length-1;i>=0;i--){
      const s=this.bursts[i],m=assets[s.cue.effect];s.age+=dt;
      if(s.age>=m.rows[0].length/m.fps||!isVisibleFx(s.cue,b,s.cue.size)){this.release(s);this.bursts.splice(i,1);}else this.draw(s);
    }
    const current=new Set<string>();
    for(const z of zones){
      current.add(z.id);if(this.seenZones.has(z.id))continue;
      this.seenZones.add(z.id);const c=zonePixelCue(z);if(c&&this.burst(c,b))this.bakedZones.add(z.id);
    }
    for(const id of this.seenZones)if(!current.has(id)){this.seenZones.delete(id);this.bakedZones.delete(id);}
  }
  reset(){
    for(const s of this.bursts)this.release(s);this.bursts.length=0;
    for(const s of this.flights.values())this.release(s);this.flights.clear();
    this.seenZones.clear();this.bakedZones.clear();this.shown.clear();this.replaced.clear();this.clock=0;
  }
  destroy(){
    this.destroyed=true;this.reset();for(const node of this.pool)node.destroy();this.pool.length=0;this.ready=false;
    if(this.scene.textures.exists(KEY))this.scene.textures.remove(KEY);
  }
}
