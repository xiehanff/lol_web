import { direction, groundLanding, rayCircle, terrainDistance } from './aim';
import type { HeroPose } from './heroArt';
import { SoundEngine } from './audio';
import { MapRenderer } from './mapRenderer';
import type {
  MapConfig,
  SkillKey,
  SnapshotMessage,
  SnapshotMinion,
  SnapshotPlayer,
  Team,
  VfxEvent,
} from './protocol';
import {
  drawPixelNexus,
  drawPixelTurret,
  getChampionSprite,
  getMinionSprite,
} from './sprites';

interface InterpPos {
  x: number;
  y: number;
  z: number;
}

interface FloatingText {
  x: number;
  y: number;
  text: string;
  color: string;
  life: number;
  maxLife: number;
  vy: number;
  size: number;
}

interface ActiveVfx {
  kind: VfxEvent['kind'];
  x: number;
  y: number;
  x2?: number;
  y2?: number;
  angle?: number;
  radius: number;
  color: string;
  life: number;
  maxLife: number;
}

interface ClickRipple {
  x: number;
  y: number;
  color: string;
  life: number;
  maxLife: number;
}

export class GameRenderer {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private mapRenderer = new MapRenderer();
  private audio: SoundEngine;

  public map: MapConfig | null = null;
  public snapshot: SnapshotMessage | null = null;
  public localPlayerId: string | null = null;
  public localTeam: Team = 'blue';

  public camX = 0;
  public camY = 0;
  public camLocked = true;
  public attackMoveMode = false;
  public hoveredSkill: SkillKey | null = null;
  public aimedSkill: SkillKey | null = null;
  public mouseInCanvas = false;
  private zoom = 0.86;
  private renderOriginX = 0;
  private renderOriginY = 0;
  public mouseScreenX = 0;
  public mouseScreenY = 0;
  public minimapRect = { x: 0, y: 0, w: 230, h: 66 };

  private interp = new Map<string, InterpPos>();
  private floatingTexts: FloatingText[] = [];
  private activeVfx: ActiveVfx[] = [];
  private ripples: ClickRipple[] = [];
  private seenEffectIds = new Set<number>();
  private animClock = 0;
  private shakeTimer = 0;
  private shakeAmp = 0;

  constructor(canvas: HTMLCanvasElement, audio: SoundEngine) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d')!;
    this.audio = audio;
  }

  resize(): void {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.canvas.width = Math.floor(window.innerWidth * dpr);
    this.canvas.height = Math.floor(window.innerHeight * dpr);
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  get viewW(): number {
    return window.innerWidth;
  }
  get viewH(): number {
    return window.innerHeight;
  }

  screenToWorld(sx: number, sy: number): { x: number; y: number } {
    return { x: sx / this.zoom - this.renderOriginX, y: sy / this.zoom - this.renderOriginY };
  }

  addRipple(wx: number, wy: number, kind: 'move' | 'attack'): void {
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
    this.camY = p.y - this.viewH / this.zoom / 2 + 42;
    this.clampCamera();
  }

  panCameraByMinimap(sx: number, sy: number): boolean {
    if (!this.map) return false;
    const r = this.minimapRect;
    if (sx < r.x || sx > r.x + r.w || sy < r.y || sy > r.y + r.h) return false;
    const rx = (sx - r.x) / r.w;
    const ry = (sy - r.y) / r.h;
    this.camLocked = false;
    this.camX = rx * this.map.worldW - this.viewW / this.zoom / 2;
    this.camY = ry * this.map.worldH - this.viewH / this.zoom / 2;
    this.clampCamera();
    return true;
  }

  private clampCamera(): void {
    if (!this.map) return;
    const maxCamX = Math.max(0, this.map.worldW - this.viewW / this.zoom);
    const maxCamY = Math.max(0, this.map.worldH - this.viewH / this.zoom + 130);
    this.camX = Math.max(0, Math.min(maxCamX, this.camX));
    this.camY = Math.max(-80, Math.min(maxCamY, this.camY));
  }

  getLocalPlayer(): SnapshotPlayer | null {
    if (!this.snapshot || !this.localPlayerId) return null;
    return this.snapshot.players.find((p) => p.id === this.localPlayerId) ?? null;
  }

  onSnapshot(snap: SnapshotMessage): void {
    this.snapshot = snap;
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
    for (const pr of snap.projectiles) {aliveIds.add(pr.id);if(!this.interp.has(pr.id))this.interp.set(pr.id,{x:pr.x,y:pr.y,z:0});}
    for (const key of this.interp.keys()) {
      if (!aliveIds.has(key)) this.interp.delete(key);
    }

    // Consume VFX events once
    if (this.seenEffectIds.size > 400) this.seenEffectIds.clear();
    for (const eff of snap.effects) {
      if (this.seenEffectIds.has(eff.id)) continue;
      this.seenEffectIds.add(eff.id);
      this.handleVfxEvent(eff);
    }
  }

  private handleVfxEvent(eff: VfxEvent): void {
    if (eff.kind === 'dmg' || eff.kind === 'heal' || eff.kind === 'text') {
      let color = eff.color ?? '#f8fafc';
      let size = 14;
      let maxLife = 0.72;
      if (eff.kind === 'dmg') {
        if (eff.dmgType === 'true') {
          color = '#ffffff';
          size = 17;
        } else if (eff.dmgType === 'magic') {
          color = '#60a5fa';
          size = 15;
        } else {
          color = '#fb923c';
          size = 14;
        }
      } else if (eff.kind === 'heal') {
        color = '#4ade80';
        size = 15;
      } else {
        size = 16;
        maxLife = 1.05;
      }
      this.floatingTexts.push({
        x: eff.x,
        y: eff.y,
        text: eff.text ?? '',
        color,
        life: maxLife,
        maxLife,
        vy: eff.kind === 'text' ? -38 : -46,
        size,
      });
      return;
    }

    const durMap: Partial<Record<VfxEvent['kind'], number>> = {
      vayne_tumble: 0.25,
      vayne_w_proc: 0.45,
      vayne_wall_slam: 0.55,
      vayne_r: 0.65,
      malphite_w_cone: 0.28,
      malphite_e: 0.42,
      malphite_r_impact: 0.65,
      malphite_shield_break: 0.35,
      vi_q_hit: 0.36,
      vi_w_proc: 0.48,
      vi_e_cone: 0.34,
      vi_r_slam: 0.62,
      vi_shield: 0.4,
      hit: 0.16,
      death: 0.7,
      turret_destroy: 0.9,
      level_up: 0.85,
    };
    const maxLife = durMap[eff.kind] ?? 0.35;
    this.activeVfx.push({
      kind: eff.kind,
      x: eff.x,
      y: eff.y,
      x2: eff.x2,
      y2: eff.y2,
      angle: eff.angle,
      radius: eff.radius ?? 32,
      color: eff.color ?? '#ffffff',
      life: maxLife,
      maxLife,
    });

    // Audio & micro camera shake
    const me = this.getLocalPlayer();
    const nearMe = !me || Math.hypot(eff.x - me.x, eff.y - me.y) < 1100;
    if (nearMe) {
      if (eff.kind === 'hit') this.audio.playHit();
      else if (eff.kind === 'vayne_tumble') this.audio.playTumble();
      else if (eff.kind === 'vayne_w_proc') this.audio.playVayneW();
      else if (eff.kind === 'vayne_wall_slam') {
        this.audio.playWallSlam();
        this.shake(0.22, 6);
      } else if (eff.kind === 'malphite_r_impact') {
        this.audio.playRockSlam();
        this.shake(0.35, 11);
      } else if (eff.kind === 'malphite_e') {
        this.audio.playRockSlam();
        this.shake(0.18, 5);
      } else if (eff.kind === 'vi_q_hit') this.audio.playViPunch();
      else if (eff.kind === 'vi_w_proc') this.audio.playViW();
      else if (eff.kind === 'vi_r_slam') {
        this.audio.playRockSlam();
        this.shake(0.32, 10);
      } else if (eff.kind === 'vi_shield') this.audio.playShield();
      else if (eff.kind === 'death') this.audio.playKill();
      else if (eff.kind === 'level_up') this.audio.playLevelUp();
    }
  }

  private shake(dur: number, amp: number): void {
    this.shakeTimer = Math.max(this.shakeTimer, dur);
    this.shakeAmp = Math.max(this.shakeAmp, amp);
  }

  findEnemyAt(wx: number, wy: number): { id: string; kind: 'player' | 'minion' | 'structure' } | null {
    if (!this.snapshot) return null;
    const enemyTeam = this.localTeam === 'blue' ? 'red' : 'blue';

    for (const p of [...this.snapshot.players].sort((a,b) => b.y-a.y)) {
      if (!p.alive || p.team !== enemyTeam) continue;
      const ip = this.interp.get(p.id) ?? p;
      if (Math.hypot(wx - ip.x, wy - ip.y) <= p.radius + 6 || (Math.abs(wx-ip.x) <= p.radius+8 && wy >= ip.y-75-ip.z && wy <= ip.y+5-ip.z)) {
        return { id: p.id, kind: 'player' };
      }
    }
    for (const m of this.snapshot.minions) {
      if (m.team !== enemyTeam) continue;
      const im = this.interp.get(m.id) ?? m;
      if (Math.hypot(wx - im.x, wy - im.y) <= m.radius + 6 || (Math.abs(wx-im.x) <= 15 && wy >= im.y-28-im.z && wy <= im.y+4-im.z)) {
        return { id: m.id, kind: 'minion' };
      }
    }
    for (const s of this.snapshot.structures) {
      if (!s.alive || s.team !== enemyTeam) continue;
      if (Math.hypot(wx - s.x, wy - s.y) <= s.radius + 6 || (Math.abs(wx-s.x) <= s.radius-8 && wy >= s.y-106 && wy <= s.y)) {
        return { id: s.id, kind: 'structure' };
      }
    }
    return null;
  }

  render(dt: number, keysDown: Set<string>): void {
    const ctx = this.ctx;
    const w = this.viewW;
    const h = this.viewH;
    this.animClock += dt;

    ctx.fillStyle = '#071222';
    ctx.fillRect(0, 0, w, h);

    if (!this.map || !this.snapshot) {
      return;
    }

    // Smooth interpolation for entities
    const lerp = 1 - Math.exp(-dt * 18);
    for (const p of this.snapshot.players) {
      const ip = this.interp.get(p.id);
      if (ip) {
        ip.x += (p.x - ip.x) * lerp;
        ip.y += (p.y - ip.y) * lerp;
        ip.z += (p.z - ip.z) * lerp;
      }
    }
    for (const m of this.snapshot.minions) {
      const im = this.interp.get(m.id);
      if (im) {
        im.x += (m.x - im.x) * lerp;
        im.y += (m.y - im.y) * lerp;
        im.z += (m.z - im.z) * lerp;
      }
    }

    for (const pr of this.snapshot.projectiles) {const ip=this.interp.get(pr.id);if(ip){ip.x+=(pr.x-ip.x)*lerp;ip.y+=(pr.y-ip.y)*lerp;}}

    // Camera follow / edge-pan
    const me = this.getLocalPlayer();
    if (this.camLocked && me) {
      const mp = this.interp.get(me.id) ?? me;
      const targetX = mp.x - w / this.zoom / 2;
      const targetY = mp.y - h / this.zoom / 2 + 65;
      this.camX += (targetX - this.camX) * (1 - Math.exp(-dt * 10));
      this.camY += (targetY - this.camY) * (1 - Math.exp(-dt * 10));
    } else if (!this.camLocked && !keysDown.has(' ') && this.mouseInCanvas) {
      const edge = 28;
      const mm=this.minimapRect;
      const inMinimap=this.mouseScreenX>=mm.x&&this.mouseScreenX<=mm.x+mm.w&&this.mouseScreenY>=mm.y&&this.mouseScreenY<=mm.y+mm.h;
      const panSpeed = inMinimap ? 0 : 760 * dt;
      if (this.mouseScreenX < edge) this.camX -= panSpeed;
      if (this.mouseScreenX > w - edge) this.camX += panSpeed;
      if (this.mouseScreenY < edge) this.camY -= panSpeed;
      if (this.mouseScreenY > h - edge) this.camY += panSpeed;
    }
    this.clampCamera();

    let sx = 0;
    let sy = 0;
    if (this.shakeTimer > 0) {
      this.shakeTimer = Math.max(0, this.shakeTimer - dt);
      sx = (Math.random() - 0.5) * this.shakeAmp * 2;
      sy = (Math.random() - 0.5) * this.shakeAmp * 2;
    }

    ctx.save();
    this.renderOriginX = Math.round(-this.camX + sx);
    this.renderOriginY = Math.round(-this.camY + sy);
    ctx.scale(this.zoom, this.zoom);
    ctx.translate(this.renderOriginX, this.renderOriginY);

    // 1. Bridge background
    this.mapRenderer.drawBackground(ctx, this.map, this.camX, this.camY, w / this.zoom, h / this.zoom);

    // 2. Relics
    this.mapRenderer.drawRelics(ctx, this.snapshot.relics, this.animClock);

    // 3. World-unit reticles use the server's advertised geometry.
    if (me?.alive) this.drawAim(ctx, me);

    // 4. Click ripples
    for (let i = this.ripples.length - 1; i >= 0; i--) {
      const rp = this.ripples[i];
      rp.life -= dt;
      if (rp.life <= 0) {
        this.ripples.splice(i, 1);
        continue;
      }
      const p = 1 - rp.life / rp.maxLife;
      ctx.save();
      ctx.strokeStyle = rp.color;
      ctx.globalAlpha = 1 - p;
      ctx.lineWidth = 2.4;
      const r = 8 + p * 22;
      for (let q=0;q<4;q++){
        const a=q*Math.PI/2;
        ctx.beginPath();ctx.arc(rp.x,rp.y,r,a+.12,a+Math.PI/2-.12);ctx.stroke();
        ctx.beginPath();ctx.moveTo(rp.x+Math.cos(a)*(r+5),rp.y+Math.sin(a)*(r+5));ctx.lineTo(rp.x+Math.cos(a)*(r-3),rp.y+Math.sin(a)*(r-3));ctx.stroke();
      }
      ctx.fillStyle=rp.color;ctx.fillRect(rp.x-2,rp.y-2,4,4);
      ctx.restore();
    }

    // 5. Turret targeting lasers
    for (const s of this.snapshot.structures) {
      if (!s.alive || s.kind !== 'turret' || !s.targetId) continue;
      const tgt =
        this.snapshot.players.find((p) => p.id === s.targetId) ??
        this.snapshot.minions.find((m) => m.id === s.targetId);
      if (!tgt) continue;
      const tp = this.interp.get(tgt.id) ?? tgt;
      const targetingMe = tgt.id === this.localPlayerId;
      ctx.save();
      ctx.strokeStyle = targetingMe ? 'rgba(248, 113, 113, 0.9)' : 'rgba(251, 191, 36, 0.45)';
      ctx.lineWidth = targetingMe ? 3 : 2;
      ctx.beginPath();
      ctx.moveTo(s.x, s.y - 88);
      ctx.lineTo(tp.x, tp.y - 12);
      ctx.stroke();
      ctx.restore();
    }

    // 6. Depth-sorted draw list (structures, minions, players)
    type DrawItem = { sortY: number; draw: () => void };
    const drawList: DrawItem[] = [];

    for (const s of this.snapshot.structures) {
      drawList.push({
        sortY: s.y,
        draw: () => {
          if (s.kind === 'turret') {
            drawPixelTurret(ctx, s.x, s.y, s.team, s.alive, this.animClock);
            if (s.alive) this.drawUnitBar(ctx, s.x, s.y - 118, s.hp, s.maxHp, 0, 74, s.team === this.localTeam ? '#38bdf8' : '#ef4444');
          } else {
            drawPixelNexus(ctx, s.x, s.y, s.team, s.alive, s.invulnerable, this.animClock);
            if (s.alive) this.drawUnitBar(ctx, s.x, s.y - 96, s.hp, s.maxHp, 0, 92, s.team === this.localTeam ? '#38bdf8' : '#ef4444');
          }
        },
      });
    }

    for (const m of this.snapshot.minions) {
      const im = this.interp.get(m.id) ?? m;
      drawList.push({
        sortY: im.y,
        draw: () => this.drawMinion(ctx, m, im),
      });
    }

    for (const p of this.snapshot.players) {
      if (!p.alive) continue;
      const ip = this.interp.get(p.id) ?? p;
      drawList.push({
        sortY: ip.y,
        draw: () => this.drawChampion(ctx, p, ip),
      });
    }

    drawList.sort((a, b) => a.sortY - b.sortY);
    for (const item of drawList) item.draw();

    // 7. Bushes (over units slightly for natural stealth feel)
    const mePos = me ? this.interp.get(me.id) ?? me : { x: -999, y: -999 };
    this.mapRenderer.drawBushes(ctx, this.map, mePos.x, mePos.y, this.animClock);

    // 8. Projectiles
    for (const projectile of this.snapshot.projectiles) {
      const pr={...projectile,...(this.interp.get(projectile.id)??{})};
      ctx.save();
      if (pr.kind === 'malphite_q') {
        ctx.translate(pr.x,pr.y);ctx.rotate(this.animClock*8);
        ctx.fillStyle='#182636';ctx.fillRect(-13,-13,26,26);
        ctx.fillStyle='#64748b';ctx.fillRect(-10,-11,20,23);
        ctx.fillStyle='#a1aeb9';ctx.fillRect(-8,-9,11,8);
        ctx.fillStyle=pr.ownerColor;ctx.fillRect(-4,-4,8,8);
      } else if (pr.kind === 'vayne_e' || pr.kind === 'vayne_aa') {
        const ang = Math.atan2(pr.vy, pr.vx);
        ctx.translate(pr.x, pr.y);
        ctx.rotate(ang);
        ctx.fillStyle = '#fde047';
        ctx.fillRect(-16, -2, 28, 4);
        ctx.fillStyle=pr.ownerColor;ctx.fillRect(-25,-1,15,2);
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(-6, -2, 18, 4);
      } else {
        ctx.fillStyle = pr.ownerColor;
        ctx.beginPath();
        ctx.arc(pr.x, pr.y, pr.radius, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 1.5;
        ctx.stroke();
      }
      ctx.restore();
    }

    // 9. Active VFX
    this.drawVfx(ctx, dt);

    // 10. Floating damage & CC texts
    this.drawFloatingTexts(ctx, dt);

    // 11. Drifting pixel snow
    this.mapRenderer.updateAndDrawSnow(ctx, dt, this.map.worldW, this.map.worldH);

    // 12. Overhead nameplates ALWAYS on top (Username ID + Champion Name + HP/MP/Shield/CC)
    for (const p of this.snapshot.players) {
      if (!p.alive) continue;
      const ip = this.interp.get(p.id) ?? p;
      this.drawChampionNameplate(ctx, p, ip);
    }

    ctx.restore();

    // 13. Minimap (screen space, bottom-right)
    this.drawMinimap(ctx);
    this.updateCursor();
  }

  private drawAim(ctx: CanvasRenderingContext2D, me: SnapshotPlayer): void {
    if (!this.map || !this.snapshot) return;
    const mp=this.interp.get(me.id)??me;
    const cursor=this.screenToWorld(this.mouseScreenX,this.mouseScreenY);
    const target=this.findEnemyAt(cursor.x,cursor.y);
    const enemy=target && (this.snapshot.players.find(p=>p.id===target.id)??this.snapshot.minions.find(m=>m.id===target.id)??this.snapshot.structures.find(s=>s.id===target.id));
    const skill=me.viQCharge?.active?'Q':this.aimedSkill??this.hoveredSkill;
    const g=skill?me.skills[skill].geometry:undefined;
    const circle=(x:number,y:number,r:number,color:string,fill:string)=>{
      if (r<=0) return;
      ctx.save();
      ctx.fillStyle=fill;ctx.beginPath();ctx.arc(x,y,r,0,Math.PI*2);ctx.fill();
      ctx.strokeStyle=color;ctx.lineWidth=1.6;ctx.stroke();
      ctx.globalAlpha=.55;ctx.lineWidth=3;
      for (let i=0;i<4;i++) {const a=i*Math.PI/2;ctx.beginPath();ctx.arc(x,y,r,a-.08,a+.08);ctx.stroke();}
      ctx.restore();
    };
    const cyan='#93eafb',faint='rgba(79,208,232,.075)';
    ctx.save();
    for(const t of this.snapshot.structures){
      if(!t.alive||t.kind!=='turret'||t.team===me.team||Math.hypot(t.x-me.x,t.y-me.y)>t.range+me.radius+260)continue;
      const inside=Math.hypot(t.x-me.x,t.y-me.y)<=t.range+me.radius;
      circle(t.x,t.y,t.range+me.radius,inside?'#ff9b82':'rgba(240,140,102,.58)',inside?'rgba(230,69,43,.075)':'rgba(230,69,43,.025)');
    }
    if(this.attackMoveMode)circle(mp.x,mp.y,me.stats.range,'#f4b06a','rgba(244,176,106,.055)');
    if (g) {
      const aim=direction(me,this.mouseInCanvas?cursor:{x:me.x+Math.cos(me.facing)*100,y:me.y+Math.sin(me.facing)*100},me.facing);
      if(g.kind==='dash'){
        const max=g.minRange!==undefined && me.viQCharge?.active?g.minRange+(g.range-g.minRange)*me.viQCharge.ratio:g.range;
        let len=terrainDistance(this.map,this.snapshot.structures,me,aim.dx,aim.dy,max);
        if(g.corridorRadius!==undefined){
          for(const p of this.snapshot.players){if(!p.alive||p.team===me.team)continue;const radius=me.radius+p.radius+g.corridorRadius;const d=Math.hypot(p.x-me.x,p.y-me.y)<=radius?0:rayCircle(me.x,me.y,aim.dx,aim.dy,p.x,p.y,radius);if(d!==null)len=Math.min(len,d);}
        }
        if(!me.viQCharge?.active)circle(mp.x,mp.y,max,cyan,faint);
        ctx.save();ctx.translate(mp.x,mp.y);ctx.rotate(Math.atan2(aim.dy,aim.dx));
        const half=g.corridorRadius!==undefined?me.radius+g.corridorRadius:me.radius;
        const head=Math.min(len/2,24), shaft=Math.max(0,len-head);
        const gradient=ctx.createLinearGradient(0,0,Math.max(1,len),0);
        gradient.addColorStop(0,'rgba(97,221,244,.04)');gradient.addColorStop(1,'rgba(97,221,244,.28)');
        ctx.fillStyle=gradient;ctx.strokeStyle=cyan;ctx.lineWidth=1.5;
        ctx.beginPath();ctx.moveTo(0,-half*.58);ctx.lineTo(shaft,-half*.58);ctx.lineTo(shaft,-half);
        ctx.lineTo(len,0);ctx.lineTo(shaft,half);ctx.lineTo(shaft,half*.58);ctx.lineTo(0,half*.58);ctx.closePath();ctx.fill();ctx.stroke();
        for(let x=28;x<shaft;x+=30){ctx.globalAlpha=.55;ctx.beginPath();ctx.moveTo(x-6,-5);ctx.lineTo(x,0);ctx.lineTo(x-6,5);ctx.stroke();}ctx.globalAlpha=1;
        ctx.fillStyle='#d6f9ff';ctx.beginPath();ctx.moveTo(len,0);ctx.lineTo(Math.max(0,len-17),-11);ctx.lineTo(Math.max(0,len-17),11);ctx.closePath();ctx.fill();
        if(len<max-1){ctx.strokeStyle='#f5b478';ctx.setLineDash([5,7]);ctx.beginPath();ctx.moveTo(len,0);ctx.lineTo(max,0);ctx.stroke();}
        ctx.restore();
        if(me.viQCharge?.active){ctx.fillStyle='#0e1c2d';ctx.fillRect(mp.x-30,mp.y+32,60,7);ctx.fillStyle=me.viQCharge.ratio>=.99?'#f9dc88':cyan;ctx.fillRect(mp.x-29,mp.y+33,58*me.viQCharge.ratio,5);}
      }else if(g.kind==='ground'){
        circle(mp.x,mp.y,g.range,cyan,faint);
        const landing=groundLanding(this.map,this.snapshot.structures,me,this.mouseInCanvas?cursor:{x:me.x+aim.dx*g.range,y:me.y+aim.dy*g.range},g);
        circle(landing.x,landing.y,g.radius??0,'#e1c58a','rgba(241,189,104,.10)');
        ctx.setLineDash([8,7]);ctx.strokeStyle=cyan;ctx.beginPath();ctx.moveTo(mp.x,mp.y);ctx.lineTo(landing.x,landing.y);ctx.stroke();ctx.setLineDash([]);
      }else if(g.kind==='empower'){
        const aaRange=me.stats.range+((me.viEEmpowered||me.malphiteWActive)?0:g.bonusRange??0);
        circle(mp.x,mp.y,aaRange,cyan,faint);
        const origin=me.championId==='vi'?(enemy??{x:me.x+aim.dx*aaRange,y:me.y+aim.dy*aaRange}):mp;
        const ang=Math.atan2(aim.dy,aim.dx),half=g.halfAngle??0;
        ctx.strokeStyle='#f2cc87';ctx.fillStyle='rgba(241,189,104,.10)';ctx.beginPath();ctx.moveTo(origin.x,origin.y);ctx.arc(origin.x,origin.y,g.range,ang-half,ang+half);ctx.closePath();ctx.fill();ctx.stroke();
      }else{
        circle(mp.x,mp.y,g.range,cyan,faint);
        if(g.kind==='target'&&enemy){
          const valid=!this.snapshot.structures.some(s=>s.id===enemy.id)&&(me.championId!=='vi'||skill!=='R'||this.snapshot.players.some(p=>p.id===enemy.id));
          const inRange=valid&&Math.hypot(enemy.x-me.x,enemy.y-me.y)<=g.range+enemy.radius;
          circle(enemy.x,enemy.y,enemy.radius+5,inRange?'#c5fabc':'#ff867f','rgba(0,0,0,0)');
        }
      }
    }
    if(this.mouseInCanvas&&enemy&&g?.kind!=='target'){
      ctx.strokeStyle='#ff837b';ctx.lineWidth=2.5;ctx.beginPath();ctx.ellipse(enemy.x,enemy.y,enemy.radius+5,enemy.radius+5,0,0,Math.PI*2);ctx.stroke();
    }
    ctx.restore();
  }

  private updateCursor(): void {
    if (!this.mouseInCanvas) return;
    const w=this.screenToWorld(this.mouseScreenX,this.mouseScreenY);
    const r=this.minimapRect;
    const minimap=this.mouseScreenX>=r.x&&this.mouseScreenX<=r.x+r.w&&this.mouseScreenY>=r.y&&this.mouseScreenY<=r.y+r.h;
    const mode=minimap?'map':(this.aimedSkill||this.getLocalPlayer()?.viQCharge?.active)?'aim':this.findEnemyAt(w.x,w.y)||this.attackMoveMode?'attack':'move';
    if(this.canvas.dataset.cursor!==mode)this.canvas.dataset.cursor=mode;
  }

  private drawMinion(ctx: CanvasRenderingContext2D, m: SnapshotMinion, ip: InterpPos): void {
    const flipX = Math.cos(m.facing) < 0;
    const sprite = getMinionSprite(m.team, m.kind, flipX, 2);

    ctx.save();
    ctx.fillStyle = 'rgba(0,0,0,0.28)';
    ctx.beginPath();
    ctx.ellipse(ip.x, ip.y + 8, 12, 5, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(sprite, Math.round(ip.x - sprite.width / 2), Math.round(ip.y - sprite.height / 2 - ip.z - 4));

    // W stacks on minion from local player
    if (this.localPlayerId) {
      const vw = m.vayneWStacksBy[this.localPlayerId] ?? 0;
      const viw = m.viWStacksBy[this.localPlayerId] ?? 0;
      if (vw > 0) this.drawWStackRings(ctx, ip.x, ip.y, vw, '#e0f2fe', 16);
      if (viw > 0) this.drawWStackRings(ctx, ip.x, ip.y, viw, '#fbbf24', 19);
    }

    if (m.hp < m.maxHp) {
      this.drawUnitBar(ctx, ip.x, ip.y - 24 - ip.z, m.hp, m.maxHp, 0, 32, m.team === this.localTeam ? '#60a5fa' : '#f87171');
    }
    ctx.restore();
  }

  private drawChampion(ctx: CanvasRenderingContext2D, p: SnapshotPlayer, ip: InterpPos): void {
    const isMe = p.id === this.localPlayerId;
    const flipX = Math.cos(p.facing) < 0;

    const phase = Math.floor(this.animClock * 8 + (Number(p.id.split('_')[1]) || 0)) % 4;
    let frame: HeroPose = Math.floor(this.animClock * 2) % 2 ? 'breathe' : 'idle';
    if (p.viQCharge?.active) frame = 'charge';
    else if (p.dashKind) frame = p.dashKind === 'vayne_q' ? ((p.dashProgress??0)<.27?'roll1':(p.dashProgress??0)<.72?'dashQ':'roll2') : p.dashKind.endsWith('_r') ? 'dashR' : 'dashQ';
    else if (p.anim === 'cast') frame = p.castSkill ? `cast${p.castSkill}` as HeroPose : 'castQ';
    else if (p.anim === 'attack') frame = p.animTimer > .13 ? 'windup' : p.animTimer > .04 ? 'attack' : 'recover';
    else if (p.anim === 'walk') frame = (['walk1','walk2','walk3','walk4'] as const)[phase];
    else if(p.ccType==='stun') frame='stagger';

    const scale = p.championId === 'malphite' ? 2.8 : 2.55;
    const sprite = getChampionSprite(p.championId, p.themeColor, frame, flipX, scale);

    ctx.save();

    // Ground shadow
    ctx.fillStyle = 'rgba(0, 0, 0, 0.36)';
    ctx.beginPath();
    ctx.ellipse(ip.x, ip.y + 3, p.championId === 'malphite' ? 28 : 22, 10, 0, 0, Math.PI * 2);
    ctx.fill();

    // UNIQUE THEME COLOR ground ring (distinguishes identical champions immediately!)
    ctx.strokeStyle = p.themeColor.hex;
    ctx.lineWidth = isMe ? 4 : 3;
    ctx.beginPath();
    ctx.ellipse(ip.x, ip.y + 2, p.championId === 'malphite' ? 32 : 25, 13, 0, 0, Math.PI * 2);
    ctx.stroke();

    // Subtle team accent outer dashed arc
    ctx.strokeStyle = p.team === 'blue' ? 'rgba(96,165,250,0.65)' : 'rgba(248,113,113,0.65)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.ellipse(ip.x, ip.y + 2, p.championId === 'malphite' ? 36 : 29, 16, 0, 0, Math.PI * 2);
    ctx.stroke();

    // Vayne R spectral aura
    if (p.vayneRRemaining > 0) {
      ctx.save();
      ctx.strokeStyle = p.themeColor.light;
      ctx.globalAlpha = 0.65 + Math.sin(this.animClock * 10) * 0.25;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(ip.x, ip.y - 10 - ip.z, 36, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    if (p.dashKind) {
      ctx.save();ctx.translate(ip.x,ip.y-12-ip.z);ctx.rotate(p.facing);
      for(let i=0;i<5;i++){ctx.globalAlpha=(5-i)*.10;ctx.fillStyle=p.themeColor.light;ctx.fillRect(-24-i*11,-8+i*2,25,4);}
      ctx.restore();
    }
    // Invisibility shimmer (only visible to self/allies)
    if (p.invisible) {
      ctx.globalAlpha = 0.42;
    }

    ctx.imageSmoothingEnabled = false;
    const rolling=p.dashKind==='vayne_q';
    ctx.drawImage(sprite, Math.round(ip.x - sprite.width / 2), Math.round(ip.y - sprite.height * (rolling?.80:.91) - ip.z + 4));
    // Small ground accents and weapon flashes communicate action without obscuring hitboxes.
    if(p.anim==='walk'){
      const foot=(phase%2?-1:1)*9;
      ctx.globalAlpha=.6;ctx.fillStyle='#a9baca';
      ctx.fillRect(ip.x-foot-2,ip.y+5,4,3);ctx.fillRect(ip.x-foot-8,ip.y+8,2,2);
      ctx.globalAlpha=1;
    }
    if(p.anim==='attack'&&frame==='attack'){
      ctx.save();ctx.translate(ip.x+(flipX?-22:22),ip.y-36-ip.z);ctx.rotate(p.facing);
      ctx.fillStyle=p.championId==='vayne'?'#fff2ba':p.themeColor.light;
      ctx.globalAlpha=.9;ctx.fillRect(4,-2,12,4);ctx.fillRect(8,-6,4,12);ctx.restore();
    }
    if(p.viQCharge?.active){
      const pulse=.5+.5*Math.sin(this.animClock*15);ctx.strokeStyle='#b5fbff';ctx.globalAlpha=.4+pulse*.5;ctx.lineWidth=2;
      ctx.beginPath();ctx.ellipse(ip.x,ip.y+2,34,15,0,0,Math.PI*2);ctx.stroke();ctx.globalAlpha=1;
    }
    if(p.ccType==='stun'){
      ctx.globalAlpha=1;ctx.fillStyle='#ffeab0';
      for(let i=0;i<3;i++){const a=this.animClock*5+i*Math.PI*2/3;ctx.fillRect(ip.x+Math.cos(a)*18-2,ip.y-76-ip.z+Math.sin(a)*5,4,4);}
    }
    ctx.globalAlpha = 1;

    // Malphite Granite Shield rocky aura
    if (p.malphiteShieldActive) {
      ctx.strokeStyle = 'rgba(226, 232, 240, 0.78)';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.ellipse(ip.x, ip.y - 32 - ip.z, 36, 48, 0, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Vi Passive Blast Shield hextech bubble
    if (p.viPassiveShieldActive) {
      ctx.strokeStyle = p.themeColor.light;
      ctx.fillStyle = 'rgba(251, 191, 36, 0.12)';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(ip.x, ip.y - 12 - ip.z, 38, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }

    // Empowered attack glow
    if (p.vayneQEmpowered || p.viEEmpowered || p.malphiteWActive) {
      ctx.strokeStyle = '#fde047';
      ctx.lineWidth = 2;
      ctx.setLineDash([4, 4]);
      ctx.beginPath();
      ctx.arc(ip.x, ip.y - 12 - ip.z, 30, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    // W passive stack rings placed on this champion by the local player (or any viewer stacks)
    if (this.localPlayerId) {
      const vw = p.vayneWStacksBy[this.localPlayerId] ?? 0;
      const viw = p.viWStacksBy[this.localPlayerId] ?? 0;
      if (vw > 0) this.drawWStackRings(ctx, ip.x, ip.y - 6 - ip.z, vw, '#e0f2fe', 28);
      if (viw > 0) this.drawWStackRings(ctx, ip.x, ip.y - 6 - ip.z, viw, '#fbbf24', 33);
    }

    // Armor Shred icon indicator
    if (p.armorShredded > 0) {
      ctx.fillStyle = '#f97316';
      ctx.font = 'bold 11px monospace';
      ctx.textAlign = 'center';
      ctx.fillText('破甲-20%', ip.x, ip.y + 34);
    }

    ctx.restore();
  }

  private drawWStackRings(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    stacks: number,
    color: string,
    radius: number
  ): void {
    ctx.save();
    ctx.strokeStyle = color;
    ctx.lineWidth = 3;
    for (let i = 0; i < Math.min(2, stacks); i++) {
      ctx.beginPath();
      ctx.arc(x, y, radius + i * 7, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.restore();
  }

  private drawChampionNameplate(ctx: CanvasRenderingContext2D, p: SnapshotPlayer, ip: InterpPos): void {
    const isMe = p.id === this.localPlayerId;
    const baseX = Math.round(ip.x);
    const baseY = Math.round(ip.y - (p.championId === 'malphite' ? 100 : 91) - ip.z);

    ctx.save();

    // Active CC status badge above nameplate
    if (p.unstoppable) {
      ctx.fillStyle = '#fbbf24';
      ctx.font = 'bold 12px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('不可阻挡', baseX, baseY - 38);
    } else if (p.ccType && p.ccRemaining > 0) {
      const label =
        p.ccType === 'stun'
          ? '眩晕'
          : p.ccType === 'knockup'
            ? '击飞'
            : p.ccType === 'knockback'
              ? '击退'
              : p.ccType === 'as_slow'
                ? '减攻速'
                : '减速';
      ctx.fillStyle = '#fde047';
      ctx.font = 'bold 11px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(`${label} ${p.ccRemaining.toFixed(1)}s`, baseX, baseY - 38);
    }

    // Username (ID) + Champion Name badge with player's unique THEME COLOR swatch!
    const labelText = `${p.username} · ${p.championName}`;
    ctx.font = 'bold 12px "PingFang SC", "Microsoft YaHei", monospace';
    const textW = ctx.measureText(labelText).width;
    const pillW = Math.ceil(textW + 22);
    const pillX = baseX - pillW / 2;
    const pillY = baseY - 30;

    ctx.fillStyle = 'rgba(9, 13, 24, 0.86)';
    ctx.fillRect(pillX, pillY, pillW, 18);
    ctx.strokeStyle = p.themeColor.hex;
    ctx.lineWidth = 1.5;
    ctx.strokeRect(pillX, pillY, pillW, 18);

    // Theme color dot
    ctx.fillStyle = p.themeColor.hex;
    ctx.fillRect(pillX + 4, pillY + 4, 10, 10);

    // Name text
    ctx.fillStyle = '#f8fafc';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(labelText, pillX + 18, pillY + 9.5);

    // Level badge left of HP bar
    const barW = 86;
    const barX = baseX - barW / 2 + 8;
    const barY = baseY - 8;

    ctx.fillStyle = '#0f172a';
    ctx.fillRect(barX - 18, barY - 1, 17, 16);
    ctx.strokeStyle = p.themeColor.hex;
    ctx.lineWidth = 1;
    ctx.strokeRect(barX - 18, barY - 1, 17, 16);
    ctx.fillStyle = '#fef08a';
    ctx.font = 'bold 10px monospace';
    ctx.textAlign = 'center';
    ctx.fillText(String(p.level), barX - 9.5, barY + 7);

    // HP bar (emerald = self, sky blue = ally, crimson = enemy)
    const hpColor = isMe ? '#10b981' : p.team === this.localTeam ? '#38bdf8' : '#ef4444';
    this.drawUnitBar(ctx, barX + barW / 2, barY, p.hp, p.maxHp, p.shield, barW, hpColor, true);

    // Mana bar
    const mpRatio = p.maxMp > 0 ? Math.max(0, Math.min(1, p.mp / p.maxMp)) : 0;
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(barX, barY + 11, barW, 4);
    ctx.fillStyle = '#3b82f6';
    ctx.fillRect(barX, barY + 11, Math.round(barW * mpRatio), 4);

    ctx.restore();
  }

  private drawUnitBar(
    ctx: CanvasRenderingContext2D,
    centerX: number,
    y: number,
    hp: number,
    maxHp: number,
    shield: number,
    w: number,
    color: string,
    segmented = false
  ): void {
    const x = Math.round(centerX - w / 2);
    const h = segmented ? 10 : 7;
    const total = Math.max(maxHp, hp + shield);
    const hpRatio = total > 0 ? Math.max(0, Math.min(1, hp / total)) : 0;
    const shRatio = total > 0 ? Math.max(0, Math.min(1, shield / total)) : 0;

    ctx.fillStyle = '#0b1220';
    ctx.fillRect(x - 1, y - 1, w + 2, h + 2);
    ctx.fillStyle = color;
    ctx.fillRect(x, y, Math.round(w * hpRatio), h);

    if (shield > 0) {
      ctx.fillStyle = '#f8fafc';
      ctx.fillRect(x + Math.round(w * hpRatio), y, Math.round(w * shRatio), h);
    }

    if (segmented && maxHp > 200) {
      ctx.fillStyle = 'rgba(0,0,0,0.5)';
      const step = 250;
      for (let v = step; v < maxHp; v += step) {
        const sx = x + Math.round((v / total) * w);
        ctx.fillRect(sx, y, 1, h);
      }
    }
  }

  private drawVfx(ctx: CanvasRenderingContext2D, dt: number): void {
    for (let i = this.activeVfx.length - 1; i >= 0; i--) {
      const v = this.activeVfx[i];
      v.life -= dt;
      if (v.life <= 0) {
        this.activeVfx.splice(i, 1);
        continue;
      }
      const p = 1 - v.life / v.maxLife;
      const alpha = 1 - p;

      ctx.save();
      ctx.globalAlpha = alpha;
      if (v.kind === 'vayne_tumble') {
        ctx.strokeStyle = v.color;
        ctx.lineWidth=3;ctx.setLineDash([10,16]);ctx.beginPath();ctx.moveTo(v.x,v.y);ctx.lineTo(v.x2??v.x,v.y2??v.y);ctx.stroke();
        ctx.setLineDash([]);
      } else if (v.kind === 'malphite_w_cone' || v.kind === 'vi_e_cone') {
        const half = v.kind === 'malphite_w_cone' ? Math.PI / 3.5 : (22.5 * Math.PI) / 180;
        const ang = v.angle ?? 0;
        ctx.fillStyle = v.color;
        ctx.globalAlpha = alpha * 0.45;
        ctx.beginPath();
        ctx.moveTo(v.x, v.y);
        ctx.arc(v.x, v.y, v.radius * (0.4 + p * 0.6), ang - half, ang + half);
        ctx.closePath();
        ctx.fill();
        ctx.globalAlpha = alpha;
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 3;
        ctx.stroke();
      } else {
        ctx.strokeStyle = v.color;
        ctx.lineWidth = v.kind === 'malphite_r_impact' || v.kind === 'vi_r_slam' ? 7 : 4;
        ctx.beginPath();
        const radius=v.radius*(0.25+p*.75);
        if(v.kind==='malphite_e'||v.kind==='malphite_r_impact'||v.kind==='vi_r_slam'){
          ctx.globalAlpha=alpha*.16;ctx.fillStyle=v.color;ctx.beginPath();ctx.arc(v.x,v.y,v.radius,0,Math.PI*2);ctx.fill();
          ctx.globalAlpha=alpha;ctx.strokeStyle='#ddedff';ctx.beginPath();ctx.arc(v.x,v.y,v.radius,0,Math.PI*2);ctx.stroke();
          ctx.strokeStyle=v.color;
          for(let k=0;k<16;k++){const a=k*Math.PI/8;ctx.fillStyle=k%2?'#dce7ec':v.color;ctx.fillRect(v.x+Math.cos(a)*radius-3,v.y+Math.sin(a)*radius-3,6,6);}
        }
        ctx.beginPath();ctx.arc(v.x, v.y, radius, 0, Math.PI * 2);
        ctx.stroke();
        if (v.kind === 'vayne_w_proc' || v.kind === 'vayne_wall_slam' || v.kind === 'vi_w_proc') {
          ctx.fillStyle = v.color;
          ctx.globalAlpha = alpha * 0.28;
          ctx.fill();
        }
      }
      ctx.restore();
    }
  }

  private drawFloatingTexts(ctx: CanvasRenderingContext2D, dt: number): void {
    ctx.save();
    ctx.textAlign = 'center';
    for (let i = this.floatingTexts.length - 1; i >= 0; i--) {
      const f = this.floatingTexts[i];
      f.life -= dt;
      f.y += f.vy * dt;
      f.vy *= 0.94;
      if (f.life <= 0) {
        this.floatingTexts.splice(i, 1);
        continue;
      }
      ctx.globalAlpha = Math.min(1, (f.life / f.maxLife) * 1.4);
      ctx.font = `bold ${f.size}px "PingFang SC", monospace`;
      ctx.lineWidth = 3;
      ctx.strokeStyle = '#090d18';
      ctx.strokeText(f.text, Math.round(f.x), Math.round(f.y));
      ctx.fillStyle = f.color;
      ctx.fillText(f.text, Math.round(f.x), Math.round(f.y));
    }
    ctx.restore();
  }

  private drawMinimap(ctx: CanvasRenderingContext2D): void {
    if (!this.map || !this.snapshot) return;
    const mw = Math.min(260, Math.max(180, Math.floor(this.viewW * 0.21)));
    const mh = Math.floor(mw * (this.map.worldH / this.map.worldW));
    const mx = this.viewW - mw - 14;
    const my = this.viewH - mh - 14;
    this.minimapRect = { x: mx, y: my, w: mw, h: mh };

    const sx = mw / this.map.worldW;
    const sy = mh / this.map.worldH;

    ctx.save();
    ctx.fillStyle = 'rgba(7, 18, 34, 0.92)';
    ctx.fillRect(mx - 2, my - 2, mw + 4, mh + 4);
    ctx.strokeStyle = '#475569';
    ctx.lineWidth = 2;
    ctx.strokeRect(mx - 2, my - 2, mw + 4, mh + 4);

    // Bridge deck
    ctx.fillStyle = '#263f5c';
    ctx.fillRect(
      mx,
      my + this.map.bridgeTop * sy,
      mw,
      (this.map.bridgeBottom - this.map.bridgeTop) * sy
    );

    // Bushes
    ctx.fillStyle = '#1d6b5c';
    for (const b of this.map.bushes) {
      ctx.fillRect(mx + b.x * sx, my + b.y * sy, b.w * sx, b.h * sy);
    }

    // Relics
    for (const r of this.snapshot.relics) {
      if (!r.available) continue;
      ctx.fillStyle = '#34d399';
      ctx.fillRect(mx + r.x * sx - 2, my + r.y * sy - 2, 4, 4);
    }

    // Structures
    for (const s of this.snapshot.structures) {
      if (!s.alive) continue;
      ctx.fillStyle = s.team === 'blue' ? '#60a5fa' : '#f87171';
      const sz = s.kind === 'nexus' ? 6 : 4;
      ctx.fillRect(mx + s.x * sx - sz / 2, my + s.y * sy - sz / 2, sz, sz);
    }

    // Minions
    for (const m of this.snapshot.minions) {
      ctx.fillStyle = m.team === 'blue' ? '#93c5fd' : '#fca5a5';
      ctx.fillRect(mx + m.x * sx - 1, my + m.y * sy - 1, 2, 2);
    }

    // Players (colored with their unique THEME COLOR!)
    for (const p of this.snapshot.players) {
      if (!p.alive) continue;
      ctx.fillStyle = p.themeColor.hex;
      ctx.beginPath();
      ctx.arc(mx + p.x * sx, my + p.y * sy, p.id === this.localPlayerId ? 4.5 : 3.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = p.team === 'blue' ? '#e0f2fe' : '#fee2e2';
      ctx.lineWidth = 1;
      ctx.stroke();
    }

    // Viewport box
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 1.2;
    ctx.strokeRect(mx + this.camX * sx, my + this.camY * sy, this.viewW / this.zoom * sx, this.viewH / this.zoom * sy);
    ctx.restore();
  }
}
