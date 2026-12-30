import {drawBlitzV2Aim} from './blitzV2Effects';
import {drawBraumV2LineAim} from './braumV2Effects';
import {drawSwainV2Aim} from './swainV2Effects';
import {freeProjectileRay,projectileSkillVisual} from '../../server/src/projectilePlane';
import {lineBridgeDistance,projectHoveredBodyAim,projectSkillBodyAim,direction} from './aim';
import {drawRangeCircle} from './indicatorPrimitives';
import type {SnapshotPlayer,SkillGeometry} from './protocol';
import type {SkillIndicatorFrame} from './skillIndicators';
import {drawAsheVolleyAim} from './asheV2Art';
import {drawJinxLineAim} from './jinxV2Effects';
import {drawLuxLineAim} from './luxV2Indicators';
import {drawMorganaV2LineAim} from './morganaV2Art';
import {drawVeigarLineAim} from './veigarV2Indicators';
import {drawAhriV2LineAim} from './ahriV2Effects';
import {drawLeeV2LineAim} from './leeV2Effects';

/** Preview exactly the server's fixed-height ray, instead of a different
 * foot-origin corridor. Ground/targeted/dash indicators remain unchanged. */
export function drawProjectileAim(ctx:CanvasRenderingContext2D,owner:SkillIndicatorFrame,me:SnapshotPlayer,skill:string|null,g:SkillGeometry,snowball:boolean):boolean{
  const visual=snowball?'summoner_snowball':skill?projectileSkillVisual(me.championId,skill,!!me.skills.R.active):undefined;
  if(!visual||g.kind!=='line'&&!(visual==='ashe_w'&&g.kind==='cone'))return false;
  const cursor=owner.mouseInCanvas?(snowball?projectHoveredBodyAim(owner.cursor,g,{me,hover:owner.target,snapshot:owner.snapshot,interp:owner.interp}):projectSkillBodyAim(me,skill,owner.cursor,g,owner.target,owner.snapshot,owner.interp)):
    {x:me.x+Math.cos(me.facing)*g.range,y:me.y+Math.sin(me.facing)*g.range};
  const aim=direction(me,cursor,me.facing),angle=Math.atan2(aim.dy,aim.dx),distance=aim.distance;
  const ray=freeProjectileRay(me,visual,angle,distance,g.range);if(!ray)return false;
  const half=g.corridorRadius??8;
  const len=(r:typeof ray)=>lineBridgeDistance(owner.map,r.x,r.y,r.dx,r.dy,r.length,
    r.x<owner.map.bridgeLeft+half||r.x>owner.map.bridgeRight-half||r.y<owner.map.bridgeTop+half||r.y>owner.map.bridgeBottom-half?0:half);
  const clippedLength=visual==='lux_r'?ray.length:len(ray);
  const draw=(r:typeof ray)=>{
    const start={x:r.x,y:r.y-r.height},length=clippedLength;
    if(visual==='ashe_w'){drawAsheVolleyAim(ctx,start,r.angle,length,g.halfAngle??.4);return;}
    if(visual==='jinx_w'||visual==='jinx_r'){drawJinxLineAim(ctx,start,r.angle,length,half,visual==='jinx_r');return;}
    if(visual==='lux_q'||visual==='lux_w'||visual==='lux_r'){drawLuxLineAim(ctx,start.x,start.y,r.angle,length,half,visual==='lux_q'?'Q':visual==='lux_w'?'W':'R');return;}
    if(visual==='morgana_q'){drawMorganaV2LineAim(ctx,start,r.angle,length,half);return;}
    if(visual==='veigar_q'){drawVeigarLineAim(ctx,start.x,start.y,r.angle,length,half);return;}
    if(visual==='swain_e_out'||visual==='swain_r_e_out'){drawSwainV2Aim(ctx,'E',{...g,range:length},start.x,start.y,r.angle);return;}
    if(visual==='blitz_hook'||visual==='braum_q'){
      const preview={...me,...start,facing:r.angle},frame={...owner,mouseInCanvas:true,cursor:{x:start.x+r.dx*length,y:start.y+r.dy*length}},geometry={...g,range:length,wallMargin:undefined};
      if(visual==='blitz_hook')drawBlitzV2Aim(ctx,frame,preview,'Q',geometry);
      else drawBraumV2LineAim(ctx,frame,preview,'Q',geometry);
      return;
    }
    const gold=visual==='pantheon_q_throw'||visual==='leona_e';
    if(visual==='pantheon_q_throw')drawRangeCircle(ctx,start.x,start.y,g.closeRadius??g.range,'#ffcf81','rgba(244,187,104,.045)');
    ctx.save();ctx.translate(start.x,start.y);ctx.rotate(r.angle);
    ctx.strokeStyle=gold?'#ffcf81':'#93eafb';ctx.fillStyle=gold?'rgba(244,187,104,.18)':'rgba(79,208,232,.12)';ctx.lineWidth=1.5;
    ctx.fillRect(0,-half,length,half*2);ctx.strokeRect(0,-half,length,half*2);
    if(visual==='ahri_q_out'||visual==='ahri_e')drawAhriV2LineAim(ctx,length,half,visual==='ahri_q_out');
    if(visual==='leesin_q')drawLeeV2LineAim(ctx,length,half);
    ctx.restore();
  };
  draw(ray);
  if(visual==='pantheon_q_throw'&&me.skills.Q.active){
    const ratio=Math.max(0,Math.min(1,me.skills.Q.chargeRatio??0));
    ctx.fillStyle='#15202e';ctx.fillRect(me.x-52,me.y+23,104,19);
    ctx.fillStyle=ratio>=.99?'#ffe09b':'#f0a85e';ctx.fillRect(me.x-50,me.y+39,100*ratio,3);
    ctx.font='bold 12px sans-serif';ctx.textAlign='center';
    ctx.fillText(`${Math.round(ratio*100)}% · ${Math.round(clippedLength)}`,me.x,me.y+36);
  }
  return true;
}
