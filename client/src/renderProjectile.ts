import {drawMalphiteQProjectile} from './malphiteV2Effects';
import {drawVayneBolt} from './vayneV2Art';
import {drawHeroProjectile} from './renderHeroEffects';
import type {GameRenderer} from './renderer';
import type {SnapshotProjectile} from './protocol';

export function drawArenaProjectile(owner:GameRenderer,ctx:CanvasRenderingContext2D,pr:SnapshotProjectile,clock=owner.animClock):void{
  ctx.save();
  if(pr.kind==='hero_skillshot'||pr.kind==='hero_homing'||pr.kind==='hero_aa')drawHeroProjectile(owner,ctx,pr,clock);
  else if(pr.kind==='malphite_q')drawMalphiteQProjectile(ctx,pr,clock);
  else if(pr.kind==='vayne_e'||pr.kind==='vayne_aa')drawVayneBolt(ctx,pr,clock);
  else if(pr.visual==='cannon_shot'){
    ctx.translate(pr.x,pr.y);ctx.rotate(Math.atan2(pr.vy,pr.vx));ctx.fillStyle='#d98555';ctx.fillRect(-pr.radius*2,-2,pr.radius*2,4);
    ctx.fillStyle='#233145';ctx.beginPath();ctx.arc(0,0,pr.radius,0,Math.PI*2);ctx.fill();ctx.strokeStyle='#ffe2a0';ctx.lineWidth=2;ctx.stroke();
  }else{
    ctx.fillStyle=pr.ownerColor;ctx.beginPath();ctx.arc(pr.x,pr.y,pr.radius,0,Math.PI*2);ctx.fill();
    ctx.strokeStyle='#ffffff';ctx.lineWidth=1.5;ctx.stroke();
  }
  ctx.restore();
}
