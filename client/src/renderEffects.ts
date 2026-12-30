import {pointInView,segmentInView,type WorldViewport} from './worldViewport';
import {drawVayneV2Burst} from './vayneV2Art';
import {drawSkillBurst} from './skillBurstArt';
import type {
  VfxEvent
} from './protocol';

import type { GameRenderer,ActiveVfx,FloatingText } from './renderer';

const MAX_ACTIVE_VFX=128, MAX_FLOATING_TEXTS=96;
export function vfxRenderMargin(v:ActiveVfx):number{
  // Garen's sword is authored above the hit footprint, including in fallback.
  return v.visual==='garen_r'?Math.max(115,v.radius+45):v.radius+45;
}

export function handleVfxEvent(owner: GameRenderer, eff: VfxEvent): void {
    // The authoritative flurry is already a moving hero_aa projectile.
    if(eff.kind==='hero_line'&&eff.visual==='ashe_q')return;
    if (eff.kind === 'dmg' || eff.kind === 'heal' || eff.kind === 'text') {
      let color = eff.color ?? '#f8fafc';
      let size = 14;
      let maxLife = 0.72;
      if (eff.kind === 'dmg') {
        if(eff.critical){color='#ffe06b';size=23;maxLife=.95;}
        else if (eff.dmgType === 'true') {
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
      if(owner.floatingTexts.length>=MAX_FLOATING_TEXTS)owner.floatingTexts.shift();
      // Successive hits at the same target stay legible rather than stacking
      // identical glyphs at the exact same origin. Placement is cosmetic.
      let y=eff.y;
      for(let slot=0;slot<5;slot++){
        if(!owner.floatingTexts.some(f=>Math.abs(f.x-eff.x)<28&&Math.abs(f.y-y)<Math.max(f.size,size)))break;
        y-=size+2;
      }
      owner.floatingTexts.push({
        x: eff.x,
        y,
        text: (eff.text??'')+(eff.critical?'!':''),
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
      vi_q_blocked: 0.40,
      vi_w_proc: 0.48,
      vi_e_cone: 0.34,
      vi_r_slam: 0.62,
      vi_shield: 0.4,
      hit: 0.16,
      death: 0.7,
      turret_destroy: 0.9,
      level_up: 0.85,
    };
    const maxLife = eff.duration??durMap[eff.kind]??0.35;
    if(owner.activeVfx.length>=MAX_ACTIVE_VFX){
      const expendable=owner.activeVfx.findIndex(v=>!v.telegraph);
      if(expendable<0&&!eff.telegraph)return;
      owner.activeVfx.splice(Math.max(0,expendable),1);
    }
    owner.activeVfx.push({
      eventId:eff.id,
      kind: eff.kind,
      visual:eff.visual,
      x: eff.x,
      y: eff.y,
      x2: eff.x2,
      y2: eff.y2,
      angle: eff.angle,
      aimDistance:eff.aimDistance,
      halfAngle:eff.halfAngle,
      radius: eff.radius ?? 32,
      color: eff.color ?? '#ffffff',
      life: maxLife,
      maxLife,
      telegraph:eff.telegraph,
    });

    // Audio & micro camera shake
    const me = owner.getLocalPlayer();
    const nearMe = !me || Math.hypot(eff.x - me.x, eff.y - me.y) < 1100;
    if (nearMe) {
      if (eff.kind === 'hit') owner.audio.playHit();
      else if (eff.kind === 'vayne_tumble') owner.audio.playTumble();
      else if (eff.kind === 'vayne_w_proc') owner.audio.playVayneW();
      else if (eff.kind === 'vayne_wall_slam') {
        owner.audio.playWallSlam();
        owner.shake(0.22, 6);
      } else if (eff.kind === 'malphite_r_impact') {
        owner.audio.playRockSlam();
        owner.shake(0.35, 11);
      } else if (eff.kind === 'malphite_e') {
        owner.audio.playRockSlam();
        owner.shake(0.18, 5);
      } else if (eff.kind === 'vi_q_hit') owner.audio.playViPunch();
      else if (eff.kind === 'vi_w_proc') owner.audio.playViW();
      else if (eff.kind === 'vi_r_slam') {
        owner.audio.playRockSlam();
        owner.shake(0.32, 10);
      } else if (eff.kind === 'vi_shield') owner.audio.playShield();
      else if (eff.kind === 'death') owner.audio.playKill();
      else if (eff.kind === 'level_up') owner.audio.playLevelUp();
    }
  }

export function advanceEffects(owner:GameRenderer,dt:number):void{
  for(let i=owner.activeVfx.length-1;i>=0;i--){
    const effect=owner.activeVfx[i];effect.life-=dt;if(effect.life<=0)owner.activeVfx.splice(i,1);
  }
  for(let i=owner.floatingTexts.length-1;i>=0;i--){
    const text=owner.floatingTexts[i];text.life-=dt;text.y+=text.vy*dt;text.vy*=.94;
    if(text.life<=0)owner.floatingTexts.splice(i,1);
  }
  for(let i=owner.ripples.length-1;i>=0;i--){
    const ripple=owner.ripples[i];ripple.life-=dt;if(ripple.life<=0)owner.ripples.splice(i,1);
  }
}
export function drawVfx(owner: GameRenderer, ctx: CanvasRenderingContext2D,view?:WorldViewport,native?:ReadonlySet<ActiveVfx>): void {
    for (let i = owner.activeVfx.length - 1; i >= 0; i--) {
      const v = owner.activeVfx[i];if(native?.has(v)||owner.fx.pixels.hasEvent(v.eventId))continue;
      if(view&&!segmentInView(view,v.x,v.y,v.x2??v.x,v.y2??v.y,vfxRenderMargin(v)))continue;
      // Keep lifetime accurate offscreen; skip expensive themed rendering outside the viewport.
      if(owner.viewW>0&&owner.viewH>0&&owner.zoom>0){
        const left=-owner.renderOriginX,right=left+owner.viewW/owner.zoom,top=-owner.renderOriginY,bottom=top+owner.viewH/owner.zoom;
        const margin=vfxRenderMargin(v);
        if(Math.max(v.x,v.x2??v.x)+margin<left||Math.min(v.x,v.x2??v.x)-margin>right||
           Math.max(v.y,v.y2??v.y)+margin<top||Math.min(v.y,v.y2??v.y)-margin>bottom)continue;
      }
      drawOneVfx(ctx,v);
    }
}
export function drawOneVfx(ctx:CanvasRenderingContext2D,v:ActiveVfx):void{
  const p=1-v.life/v.maxLife,alpha=1-p;
  ctx.save();ctx.globalAlpha=alpha;
  if(!drawVayneV2Burst(ctx,v,p)&&!drawSkillBurst(ctx,v,p)){
    ctx.strokeStyle=v.color;ctx.lineWidth=3;
    ctx.beginPath();ctx.arc(v.x,v.y,v.radius*(.25+p*.75),0,Math.PI*2);ctx.stroke();
  }
  ctx.restore();
}
export function drawOneFloatingText(ctx:CanvasRenderingContext2D,f:FloatingText):void{
  ctx.save();ctx.textAlign='center';
  ctx.globalAlpha=Math.min(1,(f.life/f.maxLife)*1.4);
  ctx.font=`bold ${f.size}px "PingFang SC", monospace`;
  ctx.lineWidth=3;ctx.strokeStyle='#090d18';
  ctx.strokeText(f.text,Math.round(f.x),Math.round(f.y));
  ctx.fillStyle=f.color;ctx.fillText(f.text,Math.round(f.x),Math.round(f.y));ctx.restore();
}
export function drawFloatingTexts(owner:GameRenderer,ctx:CanvasRenderingContext2D,view?:WorldViewport):void{
  for(let i=owner.floatingTexts.length-1;i>=0;i--){
    const f=owner.floatingTexts[i];
    if(!view||pointInView(view,f.x,f.y,Math.max(40,f.size*f.text.length)))drawOneFloatingText(ctx,f);
  }
}