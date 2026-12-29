import type {ActiveVfx} from './renderer';
import type {SnapshotPlayer} from './protocol';
const GOLD='#f0c470',WHITE='#fff5ce',BLUE='#9bdce8',TAU=Math.PI*2;
function arc(ctx:CanvasRenderingContext2D,r:number,from:number,to:number,color:string,width:number){
  ctx.strokeStyle=color;ctx.lineWidth=width;ctx.beginPath();ctx.arc(0,0,r,from,to);ctx.stroke();
}
function sword(ctx:CanvasRenderingContext2D,length:number,width:number){
  ctx.fillStyle='#b89a61';ctx.fillRect(-width*.2,-length*.05,width*.4,length*.34);
  ctx.fillStyle=GOLD;ctx.fillRect(-width*.85,-length*.12,width*1.7,width*.16);
  ctx.fillStyle='#b4d1e2';ctx.beginPath();ctx.moveTo(-width*.46,-length*.17);ctx.lineTo(-width*.37,-length*.77);ctx.lineTo(0,-length);ctx.lineTo(width*.37,-length*.77);ctx.lineTo(width*.46,-length*.17);ctx.closePath();ctx.fill();
  ctx.fillStyle=WHITE;ctx.beginPath();ctx.moveTo(0,-length);ctx.lineTo(0,-length*.17);ctx.lineTo(width*.37,-length*.17);ctx.lineTo(width*.28,-length*.77);ctx.closePath();ctx.fill();
}
export function drawGarenV2Burst(ctx:CanvasRenderingContext2D,v:ActiveVfx,progress:number):boolean{
  if(v.kind!=='hero_area'||!v.visual?.startsWith('garen_'))return false;
  const r=v.radius,t=Math.max(0,Math.min(1,progress)),fade=1-t;
  if(!(r>0))return true;ctx.save();ctx.translate(v.x,v.y);ctx.globalAlpha=fade;
  if(v.visual==='garen_r'){
    // Execute FX is cosmetic; authoritative hit is already emitted by server.
    ctx.fillStyle='rgba(247,220,123,.17)';ctx.fillRect(-r*.6,-110,r*1.2,110);
    ctx.save();ctx.translate(0,-Math.max(0,1-t*2)*85);ctx.rotate(Math.PI);sword(ctx,100,r*.7);ctx.restore();
    arc(ctx,r*(.5+t*.5),0,TAU,WHITE,3);arc(ctx,r*(.25+t*.6),0,TAU,GOLD,4);
  }else if(v.visual==='garen_e'){
    ctx.rotate(t*TAU);for(let i=0;i<3;i++){const a=i*TAU/3;arc(ctx,r*(.82+i*.07),a,a+.85,GOLD,7-i*2);arc(ctx,r*(.82+i*.07),a,a+.85,WHITE,1.5);}
  }else if(v.visual==='garen_w'){
    // Courage's reduction flash is bronze; the shared purple shell is reserved
    // for the confirmed magic-shield amount, and remains independently drawn.
    arc(ctx,r*.9,0,TAU,GOLD,3);for(let i=0;i<6;i++){ctx.save();ctx.rotate(i*TAU/6+t);ctx.fillStyle=BLUE;ctx.fillRect(r*.7,-2,8,4);ctx.restore();}
  }else{
    ctx.rotate(t*1.25);arc(ctx,r*(.55+.45*t),-1.2,1.2,GOLD,6);arc(ctx,r*(.55+.45*t),-1.2,1.2,WHITE,2);
  }
  ctx.restore();return true;
}
export function drawGarenV2Aura(ctx:CanvasRenderingContext2D,p:SnapshotPlayer,x:number,y:number,clock:number){
  if(p.championId!=='garen'||!p.alive)return;
  ctx.save();ctx.translate(x,y);
  if(p.skills.E.active){
    const r=p.skills.E.geometry?.range??0;
    if(r>0){
      ctx.fillStyle='rgba(235,190,104,.085)';ctx.beginPath();ctx.arc(0,0,r,0,TAU);ctx.fill();
      arc(ctx,r,0,TAU,'rgba(247,212,139,.8)',1.4);
      for(let i=0;i<4;i++){const a=clock*14+i*TAU/4;arc(ctx,r-4,a,a+.55,GOLD,5);arc(ctx,r-5,a,a+.48,WHITE,1.2);}
    }
  }
  if(p.skills.W.active){for(let i=0;i<4;i++){const a=i*TAU/4+clock*.7;arc(ctx,p.radius+14,a,a+.55,GOLD,2);}}
  if(p.skills.Q.active){arc(ctx,p.radius+8,clock*7,clock*7+Math.PI,WHITE,3);}
  if(p.skills.passiveActive&&p.hp<p.maxHp){for(let i=0;i<3;i++){const a=clock*1.8+i*TAU/3;ctx.fillStyle='#a3dda4';ctx.fillRect(Math.cos(a)*(p.radius+5),Math.sin(a)*(p.radius+5),3,3);}}
  ctx.restore();
}
export function drawGarenExecuteLock(ctx:CanvasRenderingContext2D,x:number,y:number,r:number,inRange:boolean){
  ctx.save();ctx.translate(x,y);const color=inRange?GOLD:'#ff847c';
  arc(ctx,r,0,TAU,color,1.5);
  for(let i=0;i<4;i++){const a=i*TAU/4;arc(ctx,r+5,a-.24,a+.24,color,3);}
  ctx.save();ctx.translate(0,-r-7);ctx.rotate(Math.PI);sword(ctx,14,5);ctx.restore();ctx.restore();
}
