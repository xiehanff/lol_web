import {drawEzrealMark} from './ezrealEffects';
import {isTalonParkedBlade,parkedReplacesEndpoint,returnReplacesParkedBlade,returnReplacesOutboundEndpoint} from './talonBladePlayback';
import type {Painter} from './battleLayers';
import {drawOneVfx,drawOneFloatingText,vfxRenderMargin} from './renderEffects';
import {shouldDrawAim} from './renderAim';
import {drawArenaProjectile} from './renderProjectile';
import {projectileVisualPoint} from './projectileMuzzle';

import {
  drawPixelNexus,
  drawPixelInhibitor,
  drawPixelTurret
} from './sprites';

import {drawHeroZone,drawHeroAura} from './renderHeroEffects';
import {drawJinxWGuide} from './jinxWArt';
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
    owner.advanceEffects(dt);owner.mapRenderer.advanceSnow(dt,map.worldW,map.worldH);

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
    const terrain=owner.mapRenderer.terrainSprites(map,originX,originY,w/owner.zoom,h/owner.zoom);
    owner.layers.begin(originX,originY,owner.zoom,owner.rasterDensity,terrain);
    const pointer=owner.screenToWorld(owner.mouseScreenX,owner.mouseScreenY);
    owner.hoveredEnemyId=owner.mouseInCanvas?owner.findEnemyAt(pointer.x,pointer.y)?.id??null:null;
    const around=(x:number,y:number,r:number):WorldViewport=>({left:x-r,right:x+r,top:y-r,bottom:y+r});
    const line=(x:number,y:number,x2:number,y2:number,r:number):WorldViewport=>({left:Math.min(x,x2)-r,right:Math.max(x,x2)+r,top:Math.min(y,y2)-r,bottom:Math.max(y,y2)+r});
    const ground=(bounds:WorldViewport,paint:Painter)=>owner.layers.paintGround(paint,[bounds]);
    const foreground=(bounds:WorldViewport,paint:Painter)=>owner.layers.paintForeground(paint,[bounds]);
    const overlay=(bounds:WorldViewport,paint:Painter)=>owner.layers.paintOverlay(paint,[bounds]);

    for(const r of snapshot.relics){
      const margin=Math.max(r.healRadius,r.pickupRadius,60)+24;
      if(pointInView(view,r.x,r.y,margin))ground(around(r.x,r.y,margin),ctx=>owner.mapRenderer.drawRelics(ctx,[r],owner.animClock,view));
    }
    for(const z of snapshot.zones??[]){
      if(isTalonParkedBlade(z))continue;
      if(pointInView(view,z.x,z.y,z.radius+120))ground(around(z.x,z.y,z.radius+120),ctx=>drawHeroZone(owner,ctx,z));
    }
    for(const p of snapshot.players){
      if(!p.alive)continue;
      const ip=owner.interp.get(p.id)??p,range=Math.max(180,...Object.values(p.skills).flatMap(s=>typeof s==='object'&&s?.active?[s.geometry?.range??0]:[]))+80;
      if(pointInView(view,ip.x,ip.y,range))ground(around(ip.x,ip.y,range),ctx=>drawHeroAura(owner,ctx,p));
    }
    if(me&&shouldDrawAim({...me,...(owner.interp.get(me.id)??{})},owner,snapshot.structures))ground(view,ctx=>owner.drawAim(ctx,me));
    for(const rp of [...owner.ripples].reverse()){
      if(!pointInView(view,rp.x,rp.y,40))continue;
      ground(around(rp.x,rp.y,40),ctx=>{
        const p=1-rp.life/rp.maxLife,r=8+p*22;
        ctx.strokeStyle=rp.color;ctx.globalAlpha=1-p;ctx.lineWidth=2.4;
        for(let q=0;q<4;q++){
          const a=q*Math.PI/2;ctx.beginPath();ctx.arc(rp.x,rp.y,r,a+.12,a+Math.PI/2-.12);ctx.stroke();
          ctx.beginPath();ctx.moveTo(rp.x+Math.cos(a)*(r+5),rp.y+Math.sin(a)*(r+5));ctx.lineTo(rp.x+Math.cos(a)*(r-3),rp.y+Math.sin(a)*(r-3));ctx.stroke();
        }
        ctx.fillStyle=rp.color;ctx.fillRect(rp.x-2,rp.y-2,4,4);
      });
    }
    for(const s of snapshot.structures){
      if(!s.alive||s.kind!=='turret'||!s.targetId)continue;
      const tgt=snapshot.players.find(p=>p.id===s.targetId)??snapshot.minions.find(m=>m.id===s.targetId);
      if(!tgt)continue;
      const tp=owner.interp.get(tgt.id)??tgt;
      if(!segmentInView(view,s.x,s.y-88,tp.x,tp.y-12,16))continue;
      ground(line(s.x,s.y-88,tp.x,tp.y-12,20),ctx=>{
        const targetingMe=tgt.id===owner.localPlayerId;
        ctx.strokeStyle=targetingMe?'rgba(248, 113, 113, 0.9)':'rgba(251, 191, 36, 0.45)';ctx.lineWidth=targetingMe?3:2;
        ctx.beginPath();ctx.moveTo(s.x,s.y-88);ctx.lineTo(tp.x,tp.y-12);ctx.stroke();
      });
    }
    // 6. Phaser sorts visible direct painters by world feet.

    for(const s of snapshot.structures){
      if(!visible(s.x,s.y))continue;
      owner.layers.actor(s.id,s.y,ctx=>{
        if(s.ezrealMarked&&s.alive)drawEzrealMark(ctx,s.x,s.y,s.radius);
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
      },{left:s.x-145,right:s.x+145,top:s.y-180,bottom:s.y+95});
    }
    for(const m of snapshot.minions){
      const ip=owner.interp.get(m.id)??m,aura=m.summonAuraRadius??0,extent=Math.max(60,m.radius*3,aura+3);
      if(pointInView(view,ip.x,ip.y,Math.max(180,extent)))owner.layers.actor(m.id,ip.y,ctx=>owner.drawMinion(ctx,m,ip),{left:ip.x-extent,right:ip.x+extent,top:ip.y-Math.max(95,m.radius*4,aura+3)-Math.ceil(ip.z/64)*64,bottom:ip.y+Math.max(35,m.radius*2,aura+3)});
    }
    for(const p of snapshot.players){
      if(!p.alive&&!p.deathVisual)continue;const ip=owner.interp.get(p.id)??p;
      if(visible(ip.x,ip.y))owner.layers.actor(p.id,ip.y,ctx=>owner.drawChampion(ctx,p.id===owner.localPlayerId?owner.localPrediction.pose(p):p,ip),{left:ip.x-145,right:ip.x+145,top:ip.y-185-Math.ceil(ip.z/64)*64,bottom:ip.y+100});
    }

    const heroes=new Map(snapshot.players.map(p=>[p.id,p]));
    const projectedProjectiles=owner.projectilePlayback.sample(owner.positionInterpolator.playbackTick).map(p=>{const hero=heroes.get(p.ownerId??'');return projectileVisualPoint(p,hero?.championId,p.visual==='lux_w_return'?hero:undefined);});
    const visibleProjectiles=projectedProjectiles.filter(p=>!p.visualHidden);
    const parkedBlades=owner.talonBladePlayback.sample(owner.positionInterpolator.playbackTick).filter(z=>!returnReplacesParkedBlade(z,visibleProjectiles));
    const displayedProjectiles=visibleProjectiles.filter(p=>!parkedReplacesEndpoint(p,parkedBlades)&&!returnReplacesOutboundEndpoint(p,visibleProjectiles));
    owner.fx.update(dt,view,
      displayedProjectiles,[...(snapshot.zones??[]).filter(z=>!isTalonParkedBlade(z)),...parkedBlades],owner.interp);
    const nativeBadges=new Set<string>();
    const mePos=me?owner.interp.get(me.id)??me:{x:-999,y:-999};
    owner.layers.nativeSnow(owner.mapRenderer.visibleSnow(view));
    owner.layers.nativeBushes(owner.mapRenderer.nativeBushes(map,mePos.x,mePos.y,owner.animClock,view));
    for(const p of snapshot.players){
      if(!p.alive)continue;
      const ip=owner.interp.get(p.id)??p,badge=owner.nameplates.cachedBadge(p,owner.nameplateDensity);
      if(!badge||!pointInView(view,ip.x,ip.y,210+ip.z))continue;
      owner.layers.nativeNameplate({player:p,position:ip,localId:owner.localPlayerId,localTeam:owner.localTeam,badge,density:owner.nameplateDensity});
      nativeBadges.add(p.id);
    }
    for(const p of snapshot.players){
      if(p.championId!=='braum'||!p.alive||!p.skills.E.active)continue;
      const ip=owner.interp.get(p.id)??p;
      if(visible(ip.x,ip.y))foreground(around(ip.x,ip.y,180),ctx=>drawBraumAura(ctx,p,ip.x,ip.y,owner.animClock));
    }
    for(const p of snapshot.players){
      if(p.championId!=='jinx'||!p.alive||!p.skills.W.active)continue;
      const ip=owner.interp.get(p.id)??p,range=p.skills.W.geometry?.range??0;
      if(pointInView(view,ip.x,ip.y,range+80))foreground(around(ip.x,ip.y,range+80),ctx=>drawJinxWGuide(ctx,p,ip,owner.animClock));
    }
    for(const z of parkedBlades){
      if(!owner.fx.talonBlades.hasZone(z.id)&&pointInView(view,z.x,z.y,100))foreground(around(z.x,z.y,100),ctx=>drawHeroZone(owner,ctx,z));
    }
    for(const pr of displayedProjectiles){
      if(owner.fx.pixels.hasProjectile(pr.id)||owner.fx.talonBlades.hasProjectile(pr.id))continue;
      const margin=Math.max(180,pr.radius*8);
      if(pr.visual!=='blitz_hook'&&!pointInView(view,pr.x,pr.y,margin))continue;
      const caster=pr.visual==='blitz_hook'&&pr.ownerId?owner.interp.get(pr.ownerId):undefined;
      foreground(caster?line(caster.x,caster.y,pr.x,pr.y,margin):around(pr.x,pr.y,margin),ctx=>drawArenaProjectile(owner,ctx,pr));
    }
    for(const v of [...owner.activeVfx].reverse()){
      if(owner.fx.pixels.hasEvent(v.eventId))continue;
      const margin=vfxRenderMargin(v);
      if(!segmentInView(view,v.x,v.y,v.x2??v.x,v.y2??v.y,margin))continue;
      foreground(line(v.x,v.y,v.x2??v.x,v.y2??v.y,margin),ctx=>drawOneVfx(ctx,v));
    }
    for(const p of snapshot.players){
      if(!p.alive)continue;
      const ip=owner.interp.get(p.id)??p;
      if(!pointInView(view,ip.x,ip.y,210+ip.z))continue;
      const nativeBadge=nativeBadges.has(p.id);
      if(nativeBadge&&!p.statuses?.length&&!['annie','pantheon','masteryi'].includes(p.championId))continue;
      overlay({left:ip.x-180,right:ip.x+180,top:ip.y-ip.z-240,bottom:ip.y+50},ctx=>owner.drawChampionNameplate(ctx,p,ip,nativeBadge));
    }
    for(const f of [...owner.floatingTexts].reverse()){
      const margin=Math.max(40,f.size*f.text.length);
      if(pointInView(view,f.x,f.y,margin))overlay(around(f.x,f.y,margin),ctx=>drawOneFloatingText(ctx,f));
    }
    owner.layers.drawMinimap(owner);
    owner.layers.finish();owner.updateCursor();
  }
