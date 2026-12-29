import type {SnapshotPlayer,SnapshotStructure} from './protocol';
import type {AimPoint} from './aim';
import {drawRangeCircle} from './indicatorPrimitives';

/** Independent world warnings and ordinary attack indicators. */
export function drawWorldIndicators(ctx:CanvasRenderingContext2D,me:SnapshotPlayer,structures:SnapshotStructure[],cursor:AimPoint,attackMoveMode:boolean,mouseInCanvas:boolean):void{
  ctx.save();
    for(const t of structures){
      if(!t.alive||t.kind!=='turret'||t.team===me.team||Math.hypot(t.x-me.x,t.y-me.y)>t.range+me.radius+260)continue;
      const inside=Math.hypot(t.x-me.x,t.y-me.y)<=t.range+me.radius;
      const gap=Math.hypot(t.x-me.x,t.y-me.y)-(t.range+me.radius);
      const locked=t.targetId===me.id;
      drawRangeCircle(ctx,t.x,t.y,t.range+me.radius,locked?'#ff5e58':inside?'#ff9b82':gap<120?'#f8d389':'rgba(240,140,102,.58)',inside?'rgba(230,69,43,.075)':'rgba(230,69,43,.025)');
      if(locked||gap<120){
        ctx.fillStyle=locked?'#ff8c81':'#f8d389';ctx.font='bold 14px sans-serif';ctx.textAlign='center';
        ctx.fillText(locked?'防御塔锁定！':inside?'处于塔圈内':'前方防御塔射程',me.x,me.y+54);
      }
    }
    if(attackMoveMode){
      drawRangeCircle(ctx,me.x,me.y,me.stats.range,'#f4b06a','rgba(244,176,106,.055)');
      if(mouseInCanvas){ctx.strokeStyle='#ffcc83';ctx.lineWidth=2;ctx.beginPath();ctx.moveTo(cursor.x-9,cursor.y);ctx.lineTo(cursor.x+9,cursor.y);ctx.moveTo(cursor.x,cursor.y-9);ctx.lineTo(cursor.x,cursor.y+9);ctx.stroke();}
    }
  ctx.restore();
}
