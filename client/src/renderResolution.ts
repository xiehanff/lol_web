/** Match the physical display for typical Retina and 4K monitors. The cap is
 * protection for oversized windows, not a default quality reduction. */
export const MAX_RENDER_PIXELS=8_400_000;
export function renderDensity(width:number,height:number,deviceDensity=1):number{
  const requested=Math.max(1,Math.min(3,deviceDensity||1));
  const limit=Math.min(requested,Math.sqrt(MAX_RENDER_PIXELS/Math.max(1,width*height)));
  if(limit===requested&&Math.round(width*limit)*Math.round(height*limit)<=MAX_RENDER_PIXELS)return requested;
  return Math.floor(limit*16)/16||limit*.999;
}
export function cameraScroll(origin:number,logicalSize:number,zoom:number,density:number):number{
  return origin+logicalSize/(2*zoom)-logicalSize*density/2;
}

/** Keep the world span close to a 1080p battle even on a 4K display.
 * This changes only camera magnification; physical canvas pixels stay native. */
export function battleCameraZoom(logicalWidth:number):number{
  return Math.max(1.08,Math.min(2.5,logicalWidth/1800));
}
