/** An immutable atlas frame; the battle path never re-rasterizes standard poses. */
export interface BattleSprite {
  image: CanvasImageSource;
  width: number;
  height: number;
  source?: {x:number;y:number;size:number};
  offsetY?: number;
  heightRatio?: number;
  deathAngle?: number;
  deathAnchor?: number;
}
export function paintBattleSprite(ctx:CanvasRenderingContext2D,sprite:BattleSprite,x:number,y:number,w:number,h:number):void{
  const source=sprite.source;
  if(!source){ctx.drawImage(sprite.image,x,y,w,h);return;}
  if(sprite.deathAngle!==undefined){
    ctx.save();ctx.translate(x+w*.5,y+h*(sprite.deathAnchor??.64));ctx.rotate(sprite.deathAngle);
    ctx.drawImage(sprite.image,source.x,source.y,source.size,source.size,-w*.5,-h*.5,w,h);ctx.restore();return;
  }
  ctx.drawImage(sprite.image,source.x,source.y,source.size,source.size,x,y+h*(sprite.offsetY??0),w,h*(sprite.heightRatio??1));
}
