/** Bound the actual backing buffer even during fullscreen/monitor changes.
 * Asset resolution is independent of this compositing budget. */
export const MAX_RENDER_PIXELS=3_700_000;
export function renderDensity(width:number,height:number):number{
  const limit=Math.min(2,Math.sqrt(MAX_RENDER_PIXELS/Math.max(1,width*height)));
  return Math.floor(limit*8)/8||limit;
}
export function cameraScroll(origin:number,logicalSize:number,zoom:number,density:number):number{
  return origin+logicalSize/(2*zoom)-logicalSize*density/2;
}
