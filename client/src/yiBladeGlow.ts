import {artUrl,loadAssetImage} from './assetLoading';
const SIZE=128;
let image:HTMLImageElement|undefined,pending:Promise<boolean>|undefined,nextRetry=0;
export function loadYiBladeGlow():Promise<boolean>{
  if(image)return Promise.resolve(true);
  return pending??=loadAssetImage(artUrl('/art/masteryi-v2/blade-glow.webp','4-locked-ultimate'),24*SIZE,4*SIZE)
    .then(value=>{image=value;if(!value)nextRetry=performance.now()+5000;return !!value;}).finally(()=>{pending=undefined;});
}
export function prepareYiBladeGlow():void{
  if(image||pending||typeof Image==='undefined'||performance.now()<nextRetry)return;
  void loadYiBladeGlow();
}
/** All E glow pixels were derived from the matching source blade, not a
 * second hero sprite or an approximate light stroke. One small 2x atlas. */
export function drawYiBladeGlow(ctx:CanvasRenderingContext2D,source:{x:number;y:number;size:number}|undefined,x:number,y:number,w:number,h:number,clock:number):void{
  if(!source||!image?.complete||image.naturalWidth!==24*SIZE||image.naturalHeight!==4*SIZE)return;
  const col=source.x/source.size,row=source.y/source.size;
  ctx.save();ctx.globalAlpha*=.82+.18*Math.sin(clock*9);
  ctx.drawImage(image,col*SIZE,row*SIZE,SIZE,SIZE,x,y,w,h);ctx.restore();
}
