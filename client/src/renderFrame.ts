import {drawMalphiteQProjectile} from './malphiteV2Effects';
import {projectileVisualPoint} from './projectileMuzzle';
import {drawVayneBolt} from './vayneV2Art';
import {
  drawPixelNexus,
  drawPixelInhibitor,
  drawPixelTurret
} from './sprites';

import {drawHeroProjectile,drawHeroZones} from './renderHeroEffects';
import {drawBraumAura} from './braumEffects';
import type { GameRenderer } from './renderer';
import {pointInView,segmentInView,type WorldViewport} from './worldViewport';

export function render(owner: GameRenderer, dt: number, keysDown: Set<string>): void {
    const w = owner.viewW;
    const h = owner.viewH;
    owner.animClock += dt;

    const map=owner.map,snapshot=owner.snapshot;
    if (!map || !snapshot) {
      return;
    }

    owner.positionInterpolator.advance(dt,owner.interp);

    // Camera follow / edge-pan
    const me = owner.getLocalPlayer();
    if(me){
      const predicted=owner.localPrediction.advance(dt,me,map,snapshot.structures);
      owner.interp.set(me.id,predicted);
    }
    if ((owner.camLocked||keysDown.has(' ')) && me) {
      if (!owner.cameraInitialized) {
        owner.centerCameraOnPlayer();
      } else {
        const mp = owner.interp.get(me.id) ?? me;
        const target=owner.clampCameraPoint(mp.x-w/owner.zoom/2,mp.y-h/owner.zoom/2+65);
        const forced=me.anim==='dash'||!!me.dashKind||me.z>0||!!me.statuses?.some(s=>s.kind==='knockback'||s.kind==='knockup'||s.kind==='charm');
        const next=owner.cameraFollow.advance({x:owner.camX,y:owner.camY},target,dt,forced,me.alive,me.stats.ms,{x:w/owner.zoom,y:h/owner.zoom});
        owner.camX=next.x;owner.camY=next.y;
      }
    } else if (!owner.camLocked && !keysDown.has(' ')) {
      owner.cameraFollow.reset();
      if(owner.mouseInCanvas){
      const edge = 28;
      const mm=owner.minimapRect;
      const inMinimap=owner.mouseScreenX>=mm.x&&owner.mouseScreenX<=mm.x+mm.w&&owner.mouseScreenY>=mm.y&&owner.mouseScreenY<=mm.y+mm.h;
      const panSpeed = inMinimap ? 0 : 760 * dt;
      if (owner.mouseScreenX < edge) owner.camX -= panSpeed;
      if (owner.mouseScreenX > w - edge) owner.camX += panSpeed;
      if (owner.mouseScreenY < edge) owner.camY -= panSpeed;
      if (owner.mouseScreenY > h - edge) owner.camY += panSpeed;
      }
    }
    owner.clampCamera();

    const shake=owner.cameraShake.advance(dt);
    owner.applyCamera(shake.x,shake.y);
    const originX=-owner.renderOriginX,originY=-owner.renderOriginY;
    const view:WorldViewport={left:originX,right:originX+w/owner.zoom,top:originY,bottom:originY+h/owner.zoom};
    const visible=(x:number,y:number)=>pointInView(view,x,y,180);
    owner.layers.begin(originX,originY,owner.zoom,owner.rasterDensity,ctx=>owner.mapRenderer.drawBackground(ctx,map,originX,originY,w/owner.zoom,h/owner.zoom));
    const pointer=owner.screenToWorld(owner.mouseScreenX,owner.mouseScreenY);
    owner.hoveredEnemyId=owner.mouseInCanvas?owner.findEnemyAt(pointer.x,pointer.y)?.id??null:null;
    owner.layers.paintGround(ctx=>{
      ctx.save();ctx.scale(owner.zoom,owner.zoom);ctx.translate(owner.renderOriginX,owner.renderOriginY);

      // 2. Relics
      owner.mapRenderer.drawRelics(ctx, snapshot.relics, owner.animClock,view);
      drawHeroZones(owner,ctx);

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
      for (const s of snapshot.structures) {
        if (!s.alive || s.kind !== 'turret' || !s.targetId) continue;
        const tgt =
          snapshot.players.find((p) => p.id === s.targetId) ??
          snapshot.minions.find((m) => m.id === s.targetId);
        if (!tgt||!segmentInView(view,s.x,s.y-88,tgt.x,tgt.y-12,16)) continue;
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
    });
    // 6. Phaser sorts visible direct painters by world feet.

    for(const s of snapshot.structures){
      if(!visible(s.x,s.y))continue;
      owner.layers.actor(s.id,s.y,ctx=>{
        if(s.kind==='turret'){
          drawPixelTurret(ctx,s.x,s.y,s.team,s.alive,owner.animClock);
          if(s.alive){
            owner.drawUnitBar(ctx,s.x,s.y-118,s.hp,s.maxHp,0,74,s.team===owner.localTeam?'#38bdf8':'#ef4444');
            ctx.font='bold 10px sans-serif';ctx.textAlign='center';ctx.fillStyle=s.invulnerable?'#f7db96':'#dce8ee';
            const label=s.id.includes('nexus_turret')?'门牙塔':s.id.includes('inner_turret')?'二塔':'外塔';
            ctx.fillText(label+(s.invulnerable?' · 保护中':''),s.x,s.y-125);
          }
        }else if(s.kind==='inhibitor'){
          drawPixelInhibitor(ctx,s.x,s.y,s.team,s.alive,s.invulnerable,owner.animClock);
          if(s.alive){owner.drawUnitBar(ctx,s.x,s.y-83,s.hp,s.maxHp,0,64,s.team===owner.localTeam?'#38bdf8':'#ef4444');
            ctx.font='bold 10px sans-serif';ctx.textAlign='center';ctx.fillStyle=s.invulnerable?'#f7db96':'#dce8ee';ctx.fillText('小水晶'+(s.invulnerable?' · 保护中':''),s.x,s.y-90);}
        }else{
          drawPixelNexus(ctx,s.x,s.y,s.team,s.alive,s.invulnerable,owner.animClock);
          if(s.alive)owner.drawUnitBar(ctx,s.x,s.y-96,s.hp,s.maxHp,0,92,s.team===owner.localTeam?'#38bdf8':'#ef4444');
        }
      });
    }
    for(const m of snapshot.minions){
      const ip=owner.interp.get(m.id)??m;if(visible(ip.x,ip.y))owner.layers.actor(m.id,ip.y,ctx=>owner.drawMinion(ctx,m,ip));
    }
    for(const p of snapshot.players){
      if(!p.alive&&!p.deathVisual)continue;const ip=owner.interp.get(p.id)??p;
      if(visible(ip.x,ip.y))owner.layers.actor(p.id,ip.y,ctx=>owner.drawChampion(ctx,p.id===owner.localPlayerId?owner.localPrediction.pose(p):p,ip));
    }
    owner.layers.finish();
    const heroes=new Map(snapshot.players.map(p=>[p.id,p.championId]));
    const displayedProjectiles=owner.projectilePlayback.sample(owner.positionInterpolator.playbackTick).map(p=>projectileVisualPoint(p,heroes.get(p.ownerId??'')));
    owner.fx.update(dt,view,
      displayedProjectiles,snapshot.zones??[],owner.interp);
    owner.layers.paintForeground(ctx=>{
      ctx.save();ctx.scale(owner.zoom,owner.zoom);ctx.translate(owner.renderOriginX,owner.renderOriginY);

      // 7. Bushes (over units slightly for natural stealth feel)
      const mePos = me ? owner.interp.get(me.id) ?? me : { x: -999, y: -999 };
      owner.mapRenderer.drawBushes(ctx, map, mePos.x, mePos.y, owner.animClock,view);

      // The active defensive plane belongs above the carried sprite/grass,
      // while projectiles, combat text and nameplates stay above its glow.
      for(const p of snapshot.players){
        if(p.championId!=='braum'||!p.alive||!p.skills.E.active)continue;
        const ip=owner.interp.get(p.id)??p;
        if(visible(ip.x,ip.y))drawBraumAura(ctx,p,ip.x,ip.y,owner.animClock);
      }

      // 8. Projectiles
      for (const pr of displayedProjectiles) {
        const margin=Math.max(180,pr.radius*8);
        if(pr.visual!=='blitz_hook'&&(pr.x+margin<originX||pr.x-margin>originX+w/owner.zoom||pr.y+margin<originY||pr.y-margin>originY+h/owner.zoom))continue;
        ctx.save();
        if(pr.kind==='hero_skillshot'||pr.kind==='hero_homing'||pr.kind==='hero_aa'){
          drawHeroProjectile(owner,ctx,pr);
        }else if (pr.kind === 'malphite_q') {
          drawMalphiteQProjectile(ctx,pr,owner.animClock);
        } else if (pr.kind === 'vayne_e' || pr.kind === 'vayne_aa') {
          drawVayneBolt(ctx,pr,owner.animClock);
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
      owner.mapRenderer.updateAndDrawSnow(ctx, dt, map.worldW, map.worldH,view);

      // 12. Overhead nameplates ALWAYS on top (Username ID + Champion Name + HP/MP/Shield/CC)
      for (const p of snapshot.players) {
        if (!p.alive) continue;
        const ip = owner.interp.get(p.id) ?? p;
        if(visible(ip.x,ip.y))owner.drawChampionNameplate(ctx, p, ip);
      }

      ctx.restore();

      // 13. Minimap (screen space, bottom-right)
      owner.drawMinimap(ctx);
    });
    owner.updateCursor();
  }
