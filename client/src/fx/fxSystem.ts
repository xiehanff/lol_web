import type Phaser from 'phaser';
import type {SnapshotProjectile,SnapshotZone,VfxEvent} from '../protocol';
import {createFxTexture} from './fxAtlas';
import {TalonBladeLayer} from './talonBladeLayer';
import {PixelEffectLayer} from './pixelEffectLayer';
import {safeFxDt} from './fxTiming';
import {eventPixelCues} from './pixelEffectRules';
import {FX_PRESETS,PARTICLE_BUDGET,TrailCadence,frostBurst,isParticleImpact,isVisibleFx,projectileTrail,impactBurst,
  type FxBounds,type FxEmission,type FxPreset,type FxQuality} from './fxPresets';

type Pool={emitter:Phaser.GameObjects.Particles.ParticleEmitter;angle:number;texture:string};
type Pose={x:number;y:number};
const MAX_PENDING_EVENTS=16;

/** Native Phaser particle pools. Presentation owns no hit/vision logic and
 * consumes only the same snapshots and deduplicated VFX as the old renderer. */
export class FxSystem{
  private readonly pools=new Map<FxPreset,Pool>();
  private readonly cadence=new TrailCadence();
  readonly pixels:PixelEffectLayer;
  readonly talonBlades:TalonBladeLayer;
  private readonly zoneIds=new Set<string>();
  private pending:VfxEvent[]=[];
  private suspended=false;
  private destroyed=false;
  private quality:FxQuality='medium';
  private clock=0;
  constructor(private readonly scene:Phaser.Scene){
    this.suspended=document.hidden;
    this.pixels=new PixelEffectLayer(scene);this.talonBlades=new TalonBladeLayer(scene);
    scene.events.once('shutdown',()=>this.destroy());
  }
  get aliveCount():number{
    let n=0;for(const p of this.pools.values())n+=p.emitter.getAliveParticleCount();return n;
  }
  get budget():number{return PARTICLE_BUDGET[this.quality];}
  setQuality(quality:FxQuality):void{
    if(quality===this.quality)return;
    this.reset();this.quality=quality;this.pixels.setQuality(quality);
  }
  private pool(key:FxPreset):Pool{
    const cached=this.pools.get(key);if(cached)return cached;
    const cfg=FX_PRESETS[key],texture=createFxTexture(this.scene,key);
    const pool={angle:0,texture} as Pool;
    // Angle evaluated on emission, not every frame. Existing particles retain
    // their own velocity when the next source emits.
    pool.emitter=this.scene.add.particles(0,0,texture,{
      emitting:false,frequency:-1,maxAliveParticles:PARTICLE_BUDGET.high,maxParticles:0,
      lifespan:{min:cfg.life[0],max:cfg.life[1]},speed:{min:cfg.speed[0],max:cfg.speed[1]},
      angle:{onEmit:()=>pool.angle+(Math.random()-.5)*cfg.spread*2},
      scale:{start:cfg.scale[1],end:cfg.scale[0]*.2},alpha:{start:cfg.alpha,end:0},
      gravityY:cfg.gravity,rotate:{min:0,max:360},
    }).setDepth(9000);
    pool.emitter.reserve(12);
    this.pools.set(key,pool);
    return pool;
  }
  private emit(e:FxEmission,bounds:FxBounds):void{
    if(!Number.isFinite(e.count)||!isVisibleFx(e,bounds))return;
    const count=Math.min(e.count,this.budget-this.aliveCount);
    if(count<=0)return;
    const pool=this.pool(e.preset);pool.angle=Number.isFinite(e.angle)?e.angle:0;
    pool.emitter.emitParticleAt(e.x,e.y,count);
  }
  queue(e:VfxEvent):void{
    if(this.suspended||this.destroyed||(!isParticleImpact(e)&&!eventPixelCues(e).length))return;
    if(this.pending.length===MAX_PENDING_EVENTS)this.pending.shift();
    this.pending.push(e);
  }
  update(dt:number,bounds:FxBounds,projectiles:SnapshotProjectile[],zones:SnapshotZone[],interp:ReadonlyMap<string,Pose>):void{
    if(this.suspended||this.destroyed)return;
    dt=safeFxDt(dt);this.clock+=dt;
    this.pixels.update(dt,bounds,projectiles,zones);this.talonBlades.update(dt,bounds,projectiles,zones);
    const live=new Set<string>();
    for(const pr of projectiles){
      if(!['morgana_q','braum_q','braum_r','annie_q','jinx_w','jinx_r','jinx_rocket_aa','lux_q','lux_e_flight','lux_w','lux_w_return','syndra_e_sphere','syndra_r','veigar_q','veigar_r','maokai_r','pantheon_q_throw'].includes(pr.visual??'')&&!pr.visual?.startsWith('syndra_w_'))continue;
      live.add(pr.id);const p={...pr,...(interp.get(pr.id)??{})};
      if(this.pixels.hasProjectile(pr.id)||!isVisibleFx(p,bounds)||!this.cadence.allow(pr.id,this.clock,pr.visual==='morgana_q'?.095:.12))continue;
      for(const e of projectileTrail(p))this.emit(e,bounds);
    }
    this.cadence.retain(live);
    const currentZones=new Set<string>();
    for(const z of zones){
      if(z.visual!=='braum_r_fissure')continue;
      currentZones.add(z.id);
      if(this.zoneIds.has(z.id))continue;
      this.zoneIds.add(z.id);
      if(this.pixels.hasZone(z.id)||!isVisibleFx(z,bounds))continue;
      for(const e of frostBurst(z))this.emit(e,bounds);
    }
    for(const id of this.zoneIds)if(!currentZones.has(id))this.zoneIds.delete(id);
    for(const e of this.pending){
      const baked=this.pixels.emit(e,bounds);
      // Beam/thrust paint and measured native accents remain intact.
      if(!baked||e.kind==='hero_line'||e.kind==='malphite_r_impact'||e.visual==='malphite_q_hit')for(const emission of impactBurst(e))this.emit(emission,bounds);
    }
    this.pending.length=0;
  }
  reset():void{
    this.pixels.reset();this.talonBlades.reset();this.cadence.reset();this.zoneIds.clear();this.pending.length=0;this.clock=0;
    for(const p of this.pools.values())p.emitter.killAll();
  }
  setSuspended(hidden:boolean):void{
    if(hidden!==this.suspended){this.reset();this.suspended=hidden;}
  }
  destroy():void{
    if(this.destroyed)return;
    this.reset();this.destroyed=true;this.pixels.destroy();this.talonBlades.destroy();
    for(const p of this.pools.values()){p.emitter.destroy();if(this.scene.textures.exists(p.texture))this.scene.textures.remove(p.texture);}
    this.pools.clear();
  }
}
