/** Read the actual renderer's GPU limit; Canvas has no GL texture ceiling. */
type RendererProbe={gl?:{MAX_TEXTURE_SIZE:number;getParameter(parameter:number):unknown}};
export function rendererTextureLimit(renderer:RendererProbe|undefined):number{
  const gl=renderer?.gl;
  if(!gl)return Infinity;
  const value=gl.getParameter(gl.MAX_TEXTURE_SIZE);
  return typeof value==='number'&&Number.isFinite(value)&&value>0?Math.floor(value):2048;
}
export function fitsTexture(width:number,height:number,limit:number):boolean{
  return Number.isFinite(width)&&Number.isFinite(height)&&width>0&&height>0&&width<=limit&&height<=limit;
}
export type TextureRect={x:number;y:number;w:number;h:number};
export function textureUploadPlan(width:number,height:number,limit:number,crop?:TextureRect):{key:string;rect?:TextureRect;width:number;height:number}{
  if(fitsTexture(width,height,limit))return{key:'whole',width,height};
  const rect=crop??{x:0,y:0,w:width,h:height},scale=Math.min(1,limit/rect.w,limit/rect.h);
  return{key:[rect.x,rect.y,rect.w,rect.h].join(':'),rect,width:Math.max(1,Math.floor(rect.w*scale)),height:Math.max(1,Math.floor(rect.h*scale))};
}
