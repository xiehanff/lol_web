import type {WorldViewport} from './worldViewport';
import {ActorNameplates} from './actorNameplates';
import Phaser from 'phaser';
import { SoundEngine } from './audio';
import {PhaserBattleLayers} from './phaserBattleLayers';
import {battleCameraZoom,cameraScroll} from './renderResolution';
import {CameraFollow,CameraShake} from './cameraMotion';
import {minimapPoint} from './minimapLayout';
import {FxSystem} from './fx/fxSystem';
import { MapRenderer } from './mapRenderer';
import {LocalMovementPrediction} from './localMovementPrediction';
import {ProjectilePlayback} from './projectilePlayback';
import {TalonBladePlayback} from './talonBladePlayback';
import { PositionInterpolator } from './positionInterpolator';
import type {
  MapConfig,
  ActionKey,
  SnapshotMessage,
  SnapshotMinion,
  SnapshotPlayer,
  SnapshotProjectile,
  Team,
  VfxEvent,
} from './protocol';
import * as renderActors from './renderActors';
import * as renderAim from './renderAim';
import * as renderEffects from './renderEffects';
import * as renderFrame from './renderFrame';

export interface InterpPos {
  x: number;
  y: number;
  z: number;
}

export interface FloatingText {
  x: number;
  y: number;
  text: string;
  color: string;
  life: number;
  maxLife: number;
  vy: number;
  size: number;
}

export interface ActiveVfx {
  aimDistance?:number;
  eventId?:number;
  visual?:string;
  kind: VfxEvent['kind'];
  x: number;
  y: number;
  x2?: number;
  y2?: number;
  angle?: number;
  halfAngle?: number;
  radius: number;
  color: string;
  life: number;
  maxLife: number;
  telegraph?:boolean;
}

export interface ClickRipple {
  x: number;
  y: number;
  color: string;
  life: number;
  maxLife: number;
}

export class GameRenderer {
  canvas: HTMLCanvasElement;
  private readonly camera:Phaser.Cameras.Scene2D.Camera;
  readonly layers:PhaserBattleLayers;
  readonly fx:FxSystem;
  private readonly scene:Phaser.Scene;
  mapRenderer = new MapRenderer();
  audio: SoundEngine;

  public map: MapConfig | null = null;
  public snapshot: SnapshotMessage | null = null;
  public localPlayerId: string | null = null;
  public localTeam: Team = 'blue';

  public camX = 0;
  public camY = 0;
  public camLocked = true;
  public cameraInitialized = false;
  public attackMoveMode = false;
  public hoveredSkill: ActionKey | null = null;
  public aimedSkill: ActionKey | null = null;
  public mouseInCanvas = false;
  zoom = 1.08;
  renderOriginX = 0;
  renderOriginY = 0;
  public mouseScreenX = 0;
  public mouseScreenY = 0;
  public minimapRect = { x: 0, y: 0, w: 0, h: 0 };

  readonly nameplates=new ActorNameplates();
  interp = new Map<string, InterpPos>();
  positionInterpolator = new PositionInterpolator();
  readonly projectilePlayback=new ProjectilePlayback();
  readonly talonBladePlayback=new TalonBladePlayback();
  readonly localPrediction=new LocalMovementPrediction();
  hoveredEnemyId: string|null=null;
  floatingTexts: FloatingText[] = [];
  activeVfx: ActiveVfx[] = [];
  ripples: ClickRipple[] = [];
  private lastEffectId=0;
  private effectsSuspended=document.hidden;
  animClock = 0;
  readonly cameraFollow=new CameraFollow();
  readonly cameraShake=new CameraShake();

  constructor(scene:Phaser.Scene,audio:SoundEngine,public rasterDensity=1){
    this.scene=scene;this.canvas=scene.game.canvas;this.audio=audio;
    this.zoom=battleCameraZoom(this.viewW);
    this.camera=scene.cameras.main;this.camera.setZoom(this.zoom*rasterDensity).setRoundPixels(false);
    this.layers=new PhaserBattleLayers(scene);
    this.fx=new FxSystem(scene);
    this.applyCamera();
  }

  prepareMap(map:MapConfig):void{this.mapRenderer.prepare(map);}
  setRasterDensity(density:number):void{
    this.rasterDensity=density;
    const previousZoom=this.zoom;
    this.zoom=battleCameraZoom(this.viewW);
    this.camera.setZoom(this.zoom*density);
    if(previousZoom!==this.zoom&&this.cameraInitialized){
      if(this.camLocked)this.centerCameraOnPlayer();
      else {
        this.camX+=this.viewW/2*(1/previousZoom-1/this.zoom);
        this.camY+=this.viewH/2*(1/previousZoom-1/this.zoom);
      }
    }
    this.clampCamera();this.applyCamera();
  }
  get nameplateDensity():number{return Math.max(1,Math.ceil(this.rasterDensity*this.zoom));}
  get viewW():number{return this.scene.scale.width/this.rasterDensity;}
  get viewH():number{return this.scene.scale.height/this.rasterDensity;}

  applyCamera(shakeX=0,shakeY=0):void{
    // Phaser uses a centered zoom pivot; convert the desired upper-left
    // world coordinate into the engine's scroll coordinate.
    this.camera.setScroll(cameraScroll(this.camX-shakeX,this.viewW,this.zoom,this.rasterDensity),
      cameraScroll(this.camY-shakeY,this.viewH,this.zoom,this.rasterDensity));
    this.camera.preRender();
    const topLeft=this.camera.getWorldPoint(0,0);
    this.renderOriginX=-topLeft.x;this.renderOriginY=-topLeft.y;
  }

  screenToWorld(sx:number,sy:number):{x:number;y:number}{
    return this.camera.getWorldPoint(sx*this.rasterDensity,sy*this.rasterDensity);
  }

  addRipple(wx: number, wy: number, kind: 'move' | 'attack'): void {
    if(this.ripples.length>=32)this.ripples.shift();
    this.ripples.push({
      x: wx,
      y: wy,
      color: kind === 'move' ? '#4ade80' : '#f87171',
      life: 0.38,
      maxLife: 0.38,
    });
  }

  centerCameraOnPlayer(): void {
    const me = this.getLocalPlayer();
    if (!me || !this.map) return;
    const p = this.interp.get(me.id) ?? me;
    this.camX = p.x - this.viewW / this.zoom / 2;
    this.camY = p.y - this.viewH / this.zoom / 2 + 65;
    this.cameraFollow.reset();
    this.cameraInitialized = true;
    this.clampCamera();this.applyCamera();
  }

  panCameraByMinimap(sx: number, sy: number,dragging=false): boolean {
    if (!this.map) return false;
    const r = this.minimapRect;
    const point=minimapPoint(r,sx,sy,dragging);if(!point)return false;
    const {x:rx,y:ry}=point;
    this.camLocked = false;this.cameraFollow.reset();
    this.camX = rx * this.map.worldW - this.viewW / this.zoom / 2;
    this.camY = ry * this.map.worldH - this.viewH / this.zoom / 2;
    this.clampCamera();
    // Mouse input can arrive before the next animation frame after a minimap jump.
    this.applyCamera();
    return true;
  }

  clampCameraPoint(x:number,y:number):{x:number;y:number} {
    if (!this.map) return {x,y};
    const maxCamX = Math.max(0, this.map.worldW - this.viewW / this.zoom);
    const maxCamY = Math.max(0, this.map.worldH - this.viewH / this.zoom + 130);
    return {x:Math.max(0, Math.min(maxCamX,x)),y:Math.max(-80,Math.min(maxCamY,y))};
  }

  clampCamera():void {
    const p=this.clampCameraPoint(this.camX,this.camY);this.camX=p.x;this.camY=p.y;
  }

  resetSession():void{
    this.nameplates.clear();
    this.snapshot=null;this.map=null;this.localPlayerId=null;this.fx.reset();
    this.camX=0;this.camY=0;this.cameraInitialized=false;this.minimapRect={x:0,y:0,w:0,h:0};
    this.interp.clear();this.positionInterpolator=new PositionInterpolator();this.projectilePlayback.reset();this.talonBladePlayback.reset();
    this.lastEffectId=0;this.localPrediction.reset();this.activeVfx=[];this.floatingTexts=[];this.ripples=[];
    this.aimedSkill=null;this.hoveredSkill=null;this.hoveredEnemyId=null;this.attackMoveMode=false;
    this.cameraShake.reset();this.cameraFollow.reset();this.audio.reset();
    this.layers.reset();
  }

  getLocalPlayer(): SnapshotPlayer | null {
    if (!this.snapshot || !this.localPlayerId) return null;
    return this.snapshot.players.find((p) => p.id === this.localPlayerId) ?? null;
  }

  setSuspended(hidden:boolean):void{
    if(hidden===this.effectsSuspended)return;
    this.effectsSuspended=hidden;this.fx.setSuspended(hidden);this.audio.setSuspended(hidden);
    // Consume event IDs while hidden, but never replay transient VFX on return.
    this.activeVfx.length=this.floatingTexts.length=this.ripples.length=0;this.cameraShake.reset();
    if(!hidden)this.resumePlayback();
  }

  resumePlayback():void{
    this.positionInterpolator.resume();this.projectilePlayback.resume();this.talonBladePlayback.resume();
    this.localPrediction.reset();
    const me=this.getLocalPlayer();
    if(me&&this.snapshot)this.localPrediction.observe(this.snapshot.prediction,this.snapshot.inputAck??0,me,this.snapshot.tick);
  }

  onSnapshot(snap: SnapshotMessage): void {
    this.nameplates.prepare(snap.players,this.nameplateDensity);
    if(this.snapshot&&snap.tick<this.snapshot.tick){this.localPrediction.reset();this.fx.reset();}
    this.snapshot = snap;
    this.projectilePlayback.observe(snap.tick,snap.projectiles,snap.projectileEnds??[]);
    this.talonBladePlayback.observe(snap.tick,snap.zones??[],snap.projectileEnds??[]);
    const me=this.getLocalPlayer();
    if(me)this.localPrediction.observe(snap.prediction,snap.inputAck??0,me,snap.tick);
    this.positionInterpolator.push(snap.tick,new Map([...snap.players,...snap.minions].map(p=>[p.id,{x:p.x,y:p.y,z:p.z}])),performance.now(),this.map?{players:snap.players,localId:this.localPlayerId,map:this.map,structures:snap.structures}:undefined);
    const aliveIds = new Set<string>();

    for (const p of snap.players) {
      aliveIds.add(p.id);
      const cur = this.interp.get(p.id);
      if (!cur || Math.hypot(p.x - cur.x, p.y - cur.y) > 250) {
        // Immediate snap on spawn, respawn, or large delta (no rubberband slide!)
        this.interp.set(p.id, { x: p.x, y: p.y, z: p.z });
      }
    }
    for (const m of snap.minions) {
      aliveIds.add(m.id);
      if (!this.interp.has(m.id)) {
        this.interp.set(m.id, { x: m.x, y: m.y, z: m.z });
      }
    }
    for (const key of this.interp.keys()) {
      if (!aliveIds.has(key)) this.interp.delete(key);
    }

    this.consumeEffects(snap.effects);
  }

  consumeProjectileEnds(ends:readonly SnapshotProjectile[]):void{this.projectilePlayback.observeEnds(ends);}

  consumeEffects(effects:VfxEvent[]):void{
    // Server assigns monotonically increasing event IDs for this battle.
    // Both regular frames and fallback event packets use the same sequence.
    for(const eff of effects){
      if(eff.id<=this.lastEffectId)continue;
      this.lastEffectId=eff.id;if(this.effectsSuspended||document.hidden)continue;
      this.fx.queue(eff);this.handleVfxEvent(eff);
    }
  }

  private handleVfxEvent(eff: VfxEvent): void { return renderEffects.handleVfxEvent(this, eff); }

  shake(dur: number, amp: number): void {
    this.cameraShake.start(dur,amp);
  }

  findAllyAt(wx:number,wy:number):SnapshotPlayer|undefined{
    return this.snapshot?.players.filter(p=>p.alive&&p.team===this.localTeam&&!p.untargetable).map(p=>{
      const ip=this.interp.get(p.id)??p;
      return{p,d:Math.hypot(wx-ip.x,wy-(ip.y-35-ip.z))};
    }).filter(t=>t.d<=t.p.radius+25).sort((a,b)=>a.d-b.d)[0]?.p;
  }

  findAllyUnitAt(wx:number,wy:number):SnapshotPlayer|SnapshotMinion|undefined{
    const ally=this.findAllyAt(wx,wy);if(ally)return ally;
    return this.snapshot?.minions.filter(m=>m.team===this.localTeam).map(m=>{
      const im=this.interp.get(m.id)??m;return {m,d:Math.hypot(wx-im.x,wy-(im.y-10-im.z))};
    }).filter(({m,d})=>d<=m.radius+13).sort((a,b)=>a.d-b.d)[0]?.m;
  }

  findEnemyAt(wx: number, wy: number): { id: string; kind: 'player' | 'minion' | 'structure' } | null {
    if (!this.snapshot) return null;
    const enemyTeam = this.localTeam === 'blue' ? 'red' : 'blue';

    for (const p of [...this.snapshot.players].sort((a,b) => b.y-a.y)) {
      if (!p.alive || p.team !== enemyTeam||p.untargetable) continue;
      const ip = this.interp.get(p.id) ?? p;
      if (Math.hypot(wx - ip.x, wy - ip.y) <= p.radius + 6 || (Math.abs(wx-ip.x) <= p.radius+8 && wy >= ip.y-75-ip.z && wy <= ip.y+5-ip.z)) {
        return { id: p.id, kind: 'player' };
      }
    }
    // Pick the nearest visible enemy minion within a generous screen-space hit area.
    // Use rendered coordinates, not the newer server snapshot or insertion order.
    const minionHits=this.snapshot.minions.filter(m=>m.team===enemyTeam).map(m=>{
      const im=this.interp.get(m.id)??m;
      return {m,d:Math.hypot(wx-im.x,wy-(im.y-10-im.z))};
    }).filter(({m,d})=>d<=m.radius+13).sort((a,b)=>a.d-b.d);
    if(minionHits.length)return{id:minionHits[0].m.id,kind:'minion'};
    for (const s of this.snapshot.structures) {
      if (!s.alive || s.team !== enemyTeam) continue;
      if (Math.hypot(wx - s.x, wy - s.y) <= s.radius + 6 || (Math.abs(wx-s.x) <= s.radius-8 && wy >= s.y-106 && wy <= s.y)) {
        return { id: s.id, kind: 'structure' };
      }
    }
    return null;
  }

  render(dt: number, keysDown: Set<string>): void { return renderFrame.render(this, dt, keysDown); }

  drawAim(ctx: CanvasRenderingContext2D, me: SnapshotPlayer): void { return renderAim.drawAim(this, ctx, me); }

  updateCursor(): void { return renderAim.updateCursor(this); }

  drawMinion(ctx: CanvasRenderingContext2D, m: SnapshotMinion, ip: InterpPos): void { return renderActors.drawMinion(this, ctx, m, ip); }

  drawChampion(ctx: CanvasRenderingContext2D, p: SnapshotPlayer, ip: InterpPos): void { return renderActors.drawChampion(this, ctx, p, ip); }

  drawWStackRings(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    stacks: number,
    color: string,
    radius: number
  ): void { return renderActors.drawWStackRings(this, ctx, x, y, stacks, color, radius); }

  drawChampionNameplate(ctx: CanvasRenderingContext2D, p: SnapshotPlayer, ip: InterpPos,nativeBadge=false): void { return renderActors.drawChampionNameplate(this, ctx, p, ip,nativeBadge); }

  drawUnitBar(
    ctx: CanvasRenderingContext2D,
    centerX: number,
    y: number,
    hp: number,
    maxHp: number,
    shield: number,
    w: number,
    color: string,
    segmented = false,
    magicShield = 0
  ): void { return renderActors.drawUnitBar(this, ctx, centerX, y, hp, maxHp, shield, w, color, segmented, magicShield); }

  advanceEffects(dt:number):void{renderEffects.advanceEffects(this,dt);}
  drawVfx(ctx: CanvasRenderingContext2D,view?:WorldViewport,native?:ReadonlySet<ActiveVfx>): void { return renderEffects.drawVfx(this, ctx,view,native); }

  drawFloatingTexts(ctx: CanvasRenderingContext2D,view?:WorldViewport): void { return renderEffects.drawFloatingTexts(this, ctx,view); }

}
