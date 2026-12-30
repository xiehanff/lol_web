import Phaser from 'phaser';
import {healthBarLayout,HEALTH_SHIELD_COLOR,MAGIC_SHIELD_COLOR} from './healthBar';
const rgb=(color:string)=>Number.parseInt(color.replace('#',''),16);
export function gpuRect(g:Phaser.GameObjects.Graphics,color:string,x:number,y:number,w:number,h:number,alpha=1):void{
  if(w<=0||h<=0)return;g.fillStyle(rgb(color),alpha).fillRect(x,y,w,h);
}
export function gpuUnitBar(g:Phaser.GameObjects.Graphics,centerX:number,y:number,hp:number,maxHp:number,shield:number,w:number,color:string,segmented=false,magicShield=0):void{
  const x=Math.round(centerX-w/2),h=segmented?10:7,l=healthBarLayout(hp,maxHp,shield,magicShield);
  const hpEnd=Math.round(w*l.healthEnd),ordinaryEnd=Math.round(w*l.ordinaryEnd),magicEnd=Math.round(w*l.magicEnd);
  gpuRect(g,'#0b1220',x-1,y-1,w+2,h+2);
  gpuRect(g,color,x,y,hpEnd,h);
  gpuRect(g,HEALTH_SHIELD_COLOR,x+hpEnd,y,ordinaryEnd-hpEnd,h);
  gpuRect(g,MAGIC_SHIELD_COLOR,x+ordinaryEnd,y,magicEnd-ordinaryEnd,h);
  if(segmented&&maxHp>200)for(let v=250;v<maxHp;v+=250)gpuRect(g,'#000000',x+Math.round(v/l.capacity*w),y,1,h,.5);
}
