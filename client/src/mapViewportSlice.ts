/** Clip static map painting to the visible world rectangle; no Phaser texture
 * registration or synchronous pixel readback is needed in Canvas mode. */
export function mapViewportSlice(worldWidth:number,worldHeight:number,sourceWidth:number,sourceHeight:number,left:number,top:number,width:number,height:number){
 const x=Math.max(0,left),y=Math.max(0,top),right=Math.min(worldWidth,left+width),bottom=Math.min(worldHeight,top+height);
 if(right<=x||bottom<=y||worldWidth<=0||worldHeight<=0)return null;
 const w=right-x,h=bottom-y,kx=sourceWidth/worldWidth,ky=sourceHeight/worldHeight;
 return {sx:x*kx,sy:y*ky,sw:w*kx,sh:h*ky,x,y,w,h};
}
