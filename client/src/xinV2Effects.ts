import type {ActiveVfx,InterpPos} from './renderer';
import type {SnapshotPlayer} from './protocol';

const GOLD='#e9ba69',WHITE='#fff0be',BLUE='#78cfdf',TAU=Math.PI*2;
type Point={x:number;y:number};
const clamp=(t:number)=>Math.max(0,Math.min(1,t));

function arc(ctx:CanvasRenderingContext2D,r:number,from:number,to:number,color:string,width:number){
  ctx.beginPath();ctx.arc(0,0,r,from,to);ctx.strokeStyle=color;ctx.lineWidth=width;ctx.stroke();
}
function spear(ctx:CanvasRenderingContext2D,x:number,y:number,length:number,width:number,color:string){
  ctx.fillStyle=color;ctx.beginPath();ctx.moveTo(x+length,y);ctx.lineTo(x-width,y-width);ctx.lineTo(x-width*.25,y);ctx.lineTo(x-width,y+width);ctx.closePath();ctx.fill();
}
export function drawXinWIndicator(ctx:CanvasRenderingContext2D,origin:Point,angle:number,len:number,halfWidth:number,sweep:number,halfAngle:number){
  ctx.save();ctx.translate(origin.x,origin.y);ctx.rotate(angle);
  ctx.fillStyle='rgba(238,181,90,.11)';ctx.strokeStyle=GOLD;ctx.lineWidth=1.5;
  ctx.beginPath();ctx.moveTo(0,0);ctx.arc(0,0,sweep,-halfAngle,halfAngle);ctx.closePath();ctx.fill();ctx.stroke();
  for(let f=.5;f<1;f+=.25)arc(ctx,sweep*f,-halfAngle*.85,halfAngle*.85,'rgba(233,186,105,.35)',1);
  ctx.fillStyle='rgba(116,210,227,.10)';ctx.strokeStyle=BLUE;ctx.lineWidth=1.5;
  ctx.fillRect(0,-halfWidth,len,halfWidth*2);ctx.strokeRect(0,-halfWidth,len,halfWidth*2);
  for(let x=34;x<len-12;x+=34)spear(ctx,x,0,8,Math.min(4,halfWidth*.3),'rgba(180,230,240,.7)');
  ctx.restore();
}
export function drawXinV2Burst(ctx:CanvasRenderingContext2D,v:ActiveVfx,progress:number):boolean{
  if(!v.visual?.startsWith('xinzhao_'))return false;
  const r=v.radius,t=clamp(progress),fade=1-t;
  if(!(r>0))return true;
  ctx.save();ctx.translate(v.x,v.y);
  if(v.kind==='hero_cone'){
    const half=v.halfAngle??0;ctx.rotate(v.angle??0);
    ctx.beginPath();ctx.moveTo(0,0);ctx.arc(0,0,r,-half,half);ctx.closePath();ctx.clip();
    for(let i=0;i<3;i++){
      ctx.globalAlpha=fade*(1-i*.22);arc(ctx,r*(.65+i*.13),-half+t*half*.45,half,GOLD,7-i*2);
      arc(ctx,r*(.65+i*.13),-half+t*half*.45,half,WHITE,1.25);
    }
    for(let i=0;i<12;i++){const a=-half+(i/11)*half*2,d=r*(.55+.44*t);ctx.save();ctx.rotate(a);spear(ctx,d,0,5+7*fade,2,WHITE);ctx.restore();}
  }else if(v.kind==='hero_line'){
    const dx=(v.x2??v.x)-v.x,dy=(v.y2??v.y)-v.y,l=Math.hypot(dx,dy);ctx.rotate(Math.atan2(dy,dx));
    ctx.fillStyle=v.telegraph?'rgba(233,186,105,.10)':'rgba(120,207,223,.20)';ctx.fillRect(0,-r,l,r*2);
    ctx.strokeStyle=v.telegraph?GOLD:BLUE;ctx.setLineDash(v.telegraph?[7,6]:[]);ctx.strokeRect(0,-r,l,r*2);ctx.setLineDash([]);
    ctx.globalAlpha=v.telegraph?.8:fade;for(let i=0;i<Math.max(2,Math.ceil(l/45));i++)spear(ctx,Math.min(l-8,(i+.45)*l/Math.max(2,Math.ceil(l/45))),0,7,Math.min(r*.35,4),v.telegraph?GOLD:WHITE);
    if(!v.telegraph){ctx.fillStyle=WHITE;ctx.fillRect(0,-Math.max(1,r*.13),l,Math.max(2,r*.26));}
  }else if(v.kind==='hero_area'){
    const color=v.visual==='xinzhao_p'?'#8bddb1':v.visual==='xinzhao_e'?BLUE:GOLD;
    ctx.globalAlpha=fade;arc(ctx,r*(.25+.75*t),0,TAU,color,4);
    for(let i=0;i<10;i++){const a=i*TAU/10+t;ctx.save();ctx.rotate(a);spear(ctx,r*(.45+.5*t),0,8,3,color);ctx.restore();}
    if(v.visual==='xinzhao_r'){arc(ctx,r,0,TAU,WHITE,2);arc(ctx,r*.92,0,TAU,GOLD,6);}
  }else{ctx.restore();return false;}
  ctx.restore();return true;
}
export function drawXinV2Aura(ctx:CanvasRenderingContext2D,p:SnapshotPlayer,ip:InterpPos,clock:number){
  if(p.championId!=='xinzhao'||!p.alive)return;
  ctx.save();ctx.translate(ip.x,ip.y);
  if(p.skills.Q.active){
    const n=p.skills.Q.charges??0;
    for(let i=0;i<n;i++){ctx.save();ctx.rotate(i*TAU/3+clock*1.2);spear(ctx,p.radius+8,0,5,3,GOLD);ctx.restore();}
  }
  if(p.skills.E.active){ctx.globalAlpha=.7;arc(ctx,p.radius+7,clock*6,clock*6+Math.PI*.8,BLUE,3);}
  ctx.restore();
}

export function drawXinRRange(ctx:CanvasRenderingContext2D,x:number,y:number,r:number,clock:number){
  if(!(r>0))return;
  ctx.save();ctx.translate(x,y);
  ctx.fillStyle='rgba(108,190,210,.065)';ctx.beginPath();ctx.arc(0,0,r,0,TAU);ctx.fill();
  ctx.globalAlpha=.85;arc(ctx,r,0,TAU,BLUE,2);arc(ctx,r-4,0,TAU,GOLD,1);
  for(let i=0;i<6;i++){const a=i*TAU/6+clock*1.6;arc(ctx,r-2,a,a+.23,WHITE,4);spear(ctx,Math.cos(a)*(r-8),Math.sin(a)*(r-8),4,2,GOLD);}
  ctx.restore();
}
