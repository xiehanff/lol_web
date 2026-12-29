/** Render at up to 2x logical resolution; cap the backing buffer on large screens. */
export function renderDensity(width:number,height:number):number{
  return Math.max(1,Math.min(2,Math.floor(Math.sqrt(8_500_000/Math.max(1,width*height))*4)/4));
}
export function cameraScroll(origin:number,logicalSize:number,zoom:number,density:number):number{
  return origin+logicalSize/(2*zoom)-logicalSize*density/2;
}
