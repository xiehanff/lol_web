import {softDisc} from './skillVisualField';
import type {ActiveVfx} from './renderer';
import type {SnapshotPlayer} from './protocol';
const BLOOD='#d55f40',GOLD='#f5bf75',WHITE='#fff1be',TAU=Math.PI*2;
function ring(ctx:CanvasRenderingContext2D,r:number,color:string,width:number,start=0,end=TAU){
 ctx.beginPath();ctx.arc(0,0,r,start,end);ctx.strokeStyle=color;ctx.lineWidth=width;ctx.stroke();
}
function spark(ctx:CanvasRenderingContext2D,x:number,y:number,color:string,size:number){
 ctx.fillStyle=color;ctx.fillRect(x-size*.5,y-size*1.5,size,size*3);ctx.fillRect(x-size*1.5,y-size*.5,size*3,size);
}
export function drawTryndV2Burst(ctx:CanvasRenderingContext2D,v:ActiveVfx,progress:number):boolean{
 if(v.kind!=='hero_area'||!v.visual?.startsWith('tryndamere_'))return false;
 const r=v.radius,t=Math.max(0,Math.min(1,progress)),fade=1-t;
 if(!(r>0))return true;
 ctx.save();ctx.translate(v.x,v.y);ctx.globalAlpha=fade;
 const q=v.visual==='tryndamere_q',w=v.visual==='tryndamere_w',ult=v.visual==='tryndamere_r';
 if(q){
   ring(ctx,r*(.65+t*.45),'#93e8a4',3);
   for(let i=0;i<6;i++){const a=i*TAU/6+t; spark(ctx,Math.cos(a)*r*.7,Math.sin(a)*r*.7-28*t,'#c9ffc8',2);}
 }else if(w){
   for(let i=0;i<3;i++){const f=Math.max(.05,t-i*.16);ring(ctx,r*f,GOLD,3-i*.5);}
   softDisc(ctx,0,0,r,GOLD,.2);
 }else if(v.visual==='tryndamere_e'){
   // The blade travels with the actor; the end event leaves only a brief
   // warm impact haze and red/gold sparks, not a stationary spinning ring.
   softDisc(ctx,0,-12,r*1.1,BLOOD,.17);
   for(let i=0;i<6;i++){const a=i*TAU/6+t*.6,dist=r*(.3+.65*t);spark(ctx,Math.cos(a)*dist,Math.sin(a)*dist*.7-12,i%2?GOLD:BLOOD,2);}
 }else{
   const rad=r*(.5+.5*t);if(ult)ring(ctx,r*(.8+.2*t),BLOOD,5);
   ctx.rotate(t*TAU);for(let i=0;i<4;i++){const a=i*TAU/4;ring(ctx,rad,i%2?GOLD:BLOOD,6,a,a+.9);ring(ctx,rad-2,WHITE,1.4,a,a+.7);spark(ctx,Math.cos(a)*rad,Math.sin(a)*rad,GOLD,2);}
 }
 ctx.restore();return true;
}
export function drawTryndRageAura(ctx:CanvasRenderingContext2D,p:SnapshotPlayer,x:number,y:number,clock:number){
 if(p.championId!=='tryndamere'||!p.alive)return;
 ctx.save();ctx.translate(x,y);const rage=Math.max(0,Math.min(1,p.mp/Math.max(1,p.maxMp)));
 if(p.skills.R.active){
   ring(ctx,p.radius+15,BLOOD,3);ring(ctx,p.radius+20,GOLD,1);
   for(let i=0;i<8;i++){const a=i*TAU/8+clock*3;ring(ctx,p.radius+16,WHITE,3,a,a+.25);spark(ctx,Math.cos(a)*(p.radius+10),Math.sin(a)*(p.radius+7),GOLD,2);}
 }else if(rage>0){
   ctx.globalAlpha=.3+rage*.55;ring(ctx,p.radius+7,BLOOD,2,-Math.PI/2,-Math.PI/2+TAU*rage);
 }
 ctx.restore();
}
export function drawTryndDashIndicator(ctx:CanvasRenderingContext2D,x:number,y:number,angle:number,len:number,half:number,requested:number){
 ctx.save();ctx.translate(x,y);ctx.rotate(angle);
 ctx.fillStyle='rgba(213,95,64,.13)';ctx.fillRect(0,-half,len,half*2);ctx.strokeStyle=GOLD;ctx.lineWidth=1.4;ctx.strokeRect(0,-half,len,half*2);
 for(let i=22;i<len-8;i+=32){
   ctx.strokeStyle=GOLD;ctx.lineWidth=2;ctx.beginPath();ctx.moveTo(i-9,-half*.75);ctx.lineTo(i+4,0);ctx.lineTo(i-9,half*.75);ctx.stroke();
 }
 if(len<requested-1){ctx.strokeStyle='#f5b478';ctx.setLineDash([5,7]);ctx.beginPath();ctx.moveTo(len,0);ctx.lineTo(requested,0);ctx.stroke();ctx.setLineDash([]);ctx.beginPath();ctx.moveTo(len,-half-4);ctx.lineTo(len,half+4);ctx.stroke();}
 ctx.restore();
}
