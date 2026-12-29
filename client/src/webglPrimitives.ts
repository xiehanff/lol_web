import Phaser from 'phaser';
import type {ActorDecoration} from './battleLayers';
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
export function drawNativeActorDecor(pre:Phaser.GameObjects.Graphics,post:Phaser.GameObjects.Graphics,decor?:ActorDecoration):void{
  pre.clear();post.clear();if(!decor)return;
  const {x,y,shadowRx,shadowRy,shadowY,ring,foot,bar}=decor;
  pre.fillStyle(0x000000,ring ? .36 : .28).fillEllipse(x,y+shadowY,shadowRx*2,shadowRy*2);
  if(ring){
    pre.lineStyle(ring.width,rgb(ring.color),1).strokeEllipse(x,y+2,ring.rx*2,ring.ry*2);
    pre.lineStyle(1.5,ring.team==='blue'?0x60a5fa:0xf87171,.65).strokeEllipse(x,y+2,ring.outerRx*2,ring.outerRy*2);
  }
  if(foot){
    gpuRect(post,'#a9baca',foot.x-2,foot.y,4,3,.6);gpuRect(post,'#a9baca',foot.x-8,foot.y+3,2,2,.6);
  }
  if(bar){
    gpuUnitBar(post,bar.x,bar.y,bar.hp,bar.maxHp,0,bar.width,bar.color);
    if(bar.lastHit)gpuRect(post,'#ffe08a',x-2,bar.y-9,4,4);
  }
}
