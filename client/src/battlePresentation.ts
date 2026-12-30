import {renderDensity} from './renderResolution';

/**
 * Phaser clears the visible canvas every frame. Chromium's desynchronized
 * path may present that clear before drawing has completed. The HUD is also
 * DOM composited over the canvas, so keep the normal synchronized path.
 * Do not retain the previous GPU drawing buffer or lower the render density.
 * https://developer.chrome.com/blog/desynchronized#avoiding_flicker
 */
export const battlePresentationOptions={
  desynchronized:false,
  preserveDrawingBuffer:false,
  clearBeforeRender:true,
} as const;

export type CanvasSize={width:number;height:number;density:number};
export function battleCanvasSize(width:number,height:number,deviceDensity:number):CanvasSize{
  const density=renderDensity(width,height,deviceDensity);
  return {width:Math.max(1,Math.round(width*density)),height:Math.max(1,Math.round(height*density)),density};
}

/** Queue browser resize notifications, then flush before the next game frame
 * rather than clearing the backing buffer between two frames. */
export class BattleResizeQueue{
  private pending=false;
  readonly stats={requests:0,applied:0,unchanged:0};
  constructor(private size:CanvasSize){}
  request():void{this.pending=true;this.stats.requests++;}
  flush(read:()=>CanvasSize,apply:(size:CanvasSize,backingChanged:boolean,densityChanged:boolean)=>void):void{
    if(!this.pending)return;
    this.pending=false;
    const next=read(),backingChanged=next.width!==this.size.width||next.height!==this.size.height,densityChanged=next.density!==this.size.density;
    if(!backingChanged&&!densityChanged){this.stats.unchanged++;return;}
    apply(next,backingChanged,densityChanged);
    this.size=next;this.stats.applied++;
  }
}
