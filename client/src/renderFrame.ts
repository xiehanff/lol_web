import {
  drawPixelNexus,
  drawPixelTurret
} from './sprites';

import {rosterArtIds} from './rosterHeroArt';
import {drawHeroProjectile,drawHeroZones} from './renderHeroEffects';
import {drawBraumAura} from './braumEffects';
import type { GameRenderer } from './renderer';

export function render(owner: GameRenderer, dt: number, keysDown: Set<string>): void {
    const w = owner.viewW;
    const h = owner.viewH;
    owner.animClock += dt;

    if (!owner.map || !owner.snapshot) {
      return;
    }

    owner.positionInterpolator.advance(dt,owner.interp);

    // Camera follow / edge-pan
    const me = owner.getLocalPlayer();
    if(me){
      const predicted=owner.localPrediction.advance(dt,me,owner.map,owner.snapshot.structures);
      owner.interp.set(me.id,predicted);
    }
    if (owner.camLocked && me) {
      if (!owner.cameraInitialized) {
        owner.centerCameraOnPlayer();
      } else {
        const mp = owner.interp.get(me.id) ?? me;
        const targetX = mp.x - w / owner.zoom / 2;
        const targetY = mp.y - h / owner.zoom / 2 + 65;
        owner.camX += (targetX - owner.camX) * (1 - Math.exp(-dt * 10));
        owner.camY += (targetY - owner.camY) * (1 - Math.exp(-dt * 10));
      }
    } else if (!owner.camLocked && !keysDown.has(' ') && owner.mouseInCanvas) {
      const edge = 28;
      const mm=owner.minimapRect;
      const inMinimap=owner.mouseScreenX>=mm.x&&owner.mouseScreenX<=mm.x+mm.w&&owner.mouseScreenY>=mm.y&&owner.mouseScreenY<=mm.y+mm.h;
      const panSpeed = inMinimap ? 0 : 760 * dt;
      if (owner.mouseScreenX < edge) owner.camX -= panSpeed;
      if (owner.mouseScreenX > w - edge) owner.camX += panSpeed;
      if (owner.mouseScreenY < edge) owner.camY -= panSpeed;
      if (owner.mouseScreenY > h - edge) owner.camY += panSpeed;
    }
    owner.clampCamera();

    let sx = 0;
    let sy = 0;
    if (owner.shakeTimer > 0) {
      owner.shakeTimer = Math.max(0, owner.shakeTimer - dt);
      sx = (Math.random() - 0.5) * owner.shakeAmp * 2;
      sy = (Math.random() - 0.5) * owner.shakeAmp * 2;
    }

    owner.applyCamera(sx,sy);
    const originX=-owner.renderOriginX,originY=-owner.renderOriginY;
    owner.layers.setMap(owner.mapRenderer.getBackground(owner.map),owner.map.worldW,owner.map.worldH);
    owner.layers.begin(originX,originY,w,h,owner.zoom);
    let ctx=owner.layers.ground.texture.context;
    ctx.save();ctx.scale(owner.zoom,owner.zoom);ctx.translate(owner.renderOriginX,owner.renderOriginY);

    // 2. Relics
    owner.mapRenderer.drawRelics(ctx, owner.snapshot.relics, owner.animClock);
    drawHeroZones(owner,ctx);

    const pointer=owner.screenToWorld(owner.mouseScreenX,owner.mouseScreenY);
    owner.hoveredEnemyId=owner.mouseInCanvas?owner.findEnemyAt(pointer.x,pointer.y)?.id??null:null;
    // 3. World-unit reticles use the server's advertised geometry.
    if (me?.alive) owner.drawAim(ctx, me);

    // 4. Click ripples
    for (let i = owner.ripples.length - 1; i >= 0; i--) {
      const rp = owner.ripples[i];
      rp.life -= dt;
      if (rp.life <= 0) {
        owner.ripples.splice(i, 1);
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
    for (const s of owner.snapshot.structures) {
      if (!s.alive || s.kind !== 'turret' || !s.targetId) continue;
      const tgt =
        owner.snapshot.players.find((p) => p.id === s.targetId) ??
        owner.snapshot.minions.find((m) => m.id === s.targetId);
      if (!tgt) continue;
      const tp = owner.interp.get(tgt.id) ?? tgt;
      const targetingMe = tgt.id === owner.localPlayerId;
      ctx.save();
      ctx.strokeStyle = targetingMe ? 'rgba(248, 113, 113, 0.9)' : 'rgba(251, 191, 36, 0.45)';
      ctx.lineWidth = targetingMe ? 3 : 2;
      ctx.beginPath();
      ctx.moveTo(s.x, s.y - 88);
      ctx.lineTo(tp.x, tp.y - 12);
      ctx.stroke();
      ctx.restore();
    }

    ctx.restore();
    // 6. Native Phaser display objects hold visible world-unit textures.
    // Depth follows the actual world feet; Phaser sorts the display list.
    const visible=(x:number,y:number)=>x>=originX-180&&x<=originX+w/owner.zoom+180&&y>=originY-180&&y<=originY+h/owner.zoom+180;
    for(const s of owner.snapshot.structures){
      if(!visible(s.x,s.y))continue;
      owner.layers.actor(s.id,s.x,s.y,176,206,156,ctx=>{
        if(s.kind==='turret'){
          drawPixelTurret(ctx,s.x,s.y,s.team,s.alive,owner.animClock);
          if(s.alive){
            owner.drawUnitBar(ctx,s.x,s.y-118,s.hp,s.maxHp,0,74,s.team===owner.localTeam?'#38bdf8':'#ef4444');
            ctx.font='bold 10px sans-serif';ctx.textAlign='center';ctx.fillStyle=s.invulnerable?'#f7db96':'#dce8ee';
            const label=s.id.includes('nexus_turret')?'门牙塔':s.id.includes('inner_turret')?'二塔':'外塔';
            ctx.fillText(label+(s.invulnerable?' · 保护中':''),s.x,s.y-125);
          }
        }else{
          drawPixelNexus(ctx,s.x,s.y,s.team,s.alive,s.invulnerable,owner.animClock);
          if(s.alive)owner.drawUnitBar(ctx,s.x,s.y-96,s.hp,s.maxHp,0,92,s.team===owner.localTeam?'#38bdf8':'#ef4444');
        }
      });
    }
    for(const m of owner.snapshot.minions){
      const ip=owner.interp.get(m.id)??m;if(visible(ip.x,ip.y))owner.layers.actor(m.id,ip.x,ip.y,144,160,110,ctx=>owner.drawMinion(ctx,m,ip));
    }
    for(const p of owner.snapshot.players){
      if(!p.alive&&(!p.deathVisual||!(rosterArtIds as readonly string[]).includes(p.championId)))continue;const ip=owner.interp.get(p.id)??p;
      if(visible(ip.x,ip.y))owner.layers.actor(p.id,ip.x,ip.y,224,240,186,ctx=>owner.drawChampion(ctx,p.id===owner.localPlayerId?owner.localPrediction.pose(p):p,ip));
    }
    owner.layers.finish();
    owner.fx.update(dt,{left:originX,right:originX+w/owner.zoom,top:originY,bottom:originY+h/owner.zoom},
      owner.snapshot.projectiles,owner.snapshot.zones??[],owner.interp);
    ctx=owner.layers.foreground.texture.context;
    ctx.save();ctx.scale(owner.zoom,owner.zoom);ctx.translate(owner.renderOriginX,owner.renderOriginY);

    // 7. Bushes (over units slightly for natural stealth feel)
    const mePos = me ? owner.interp.get(me.id) ?? me : { x: -999, y: -999 };
    owner.mapRenderer.drawBushes(ctx, owner.map, mePos.x, mePos.y, owner.animClock);

    // The active defensive plane belongs above the carried sprite/grass,
    // while projectiles, combat text and nameplates stay above its glow.
    for(const p of owner.snapshot.players){
      if(p.championId!=='braum'||!p.alive||!p.skills.E.active)continue;
      const ip=owner.interp.get(p.id)??p;
      if(visible(ip.x,ip.y))drawBraumAura(ctx,p,ip.x,ip.y,owner.animClock);
    }

    // 8. Projectiles
    for (const projectile of owner.snapshot.projectiles) {
      const pr={...projectile,...(owner.interp.get(projectile.id)??{})};
      ctx.save();
      if(pr.kind==='hero_skillshot'||pr.kind==='hero_homing'||pr.kind==='hero_aa'){
        drawHeroProjectile(owner,ctx,pr);
      }else if (pr.kind === 'malphite_q') {
        ctx.translate(pr.x,pr.y);ctx.rotate(owner.animClock*8);ctx.scale(pr.radius/16,pr.radius/16);
        ctx.fillStyle='#182636';ctx.fillRect(-13,-13,26,26);
        ctx.fillStyle='#64748b';ctx.fillRect(-10,-11,20,23);
        ctx.fillStyle='#a1aeb9';ctx.fillRect(-8,-9,11,8);
        ctx.fillStyle=pr.ownerColor;ctx.fillRect(-4,-4,8,8);
      } else if (pr.kind === 'vayne_e' || pr.kind === 'vayne_aa') {
        const ang = Math.atan2(pr.vy, pr.vx);
        ctx.translate(pr.x, pr.y);
        ctx.rotate(ang);
        ctx.scale(pr.radius/6,pr.radius/6);
        ctx.fillStyle = '#fde047';
        ctx.fillRect(-16, -2, 28, 4);
        ctx.fillStyle=pr.ownerColor;ctx.fillRect(-25,-1,15,2);
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(-6, -2, 18, 4);
      } else if(pr.visual==='cannon_shot'){
        ctx.translate(pr.x,pr.y);ctx.rotate(Math.atan2(pr.vy,pr.vx));ctx.fillStyle='#d98555';ctx.fillRect(-pr.radius*2,-2,pr.radius*2,4);
        ctx.fillStyle='#233145';ctx.beginPath();ctx.arc(0,0,pr.radius,0,Math.PI*2);ctx.fill();ctx.strokeStyle='#ffe2a0';ctx.lineWidth=2;ctx.stroke();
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
    owner.drawVfx(ctx, dt);

    // 10. Floating damage & CC texts
    owner.drawFloatingTexts(ctx, dt);

    // 11. Drifting pixel snow
    owner.mapRenderer.updateAndDrawSnow(ctx, dt, owner.map.worldW, owner.map.worldH);

    // 12. Overhead nameplates ALWAYS on top (Username ID + Champion Name + HP/MP/Shield/CC)
    for (const p of owner.snapshot.players) {
      if (!p.alive) continue;
      const ip = owner.interp.get(p.id) ?? p;
      owner.drawChampionNameplate(ctx, p, ip);
    }

    ctx.restore();

    // 13. Minimap (screen space, bottom-right)
    owner.drawMinimap(ctx);
    owner.updateCursor();
  }
