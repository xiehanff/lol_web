import type {SnapshotProjectile} from './protocol';
const GOLD='#f5bd58',PALE='#fff4bf',CYAN='#c8faff';
/** Distinct arcane visuals on the already projected authoritative trajectory.
 * The 8way plasma sprite owns Q when loaded; this is its readable fallback. */
export function drawEzrealProjectile(ctx:CanvasRenderingContext2D,p:SnapshotProjectile,clock:number):boolean{
 const visual=p.visual??'';
 if(!visual.startsWith('ezreal_'))return false;
 const r=p.radius;
 if(visual==='ezreal_r'){
  // Wide luminous crescent, never a collision rectangle. Airy tips trail behind.
  ctx.save();const outerAlpha=ctx.globalAlpha;
  for(const [scale,alpha,color] of [[1.2,.24,GOLD],[1,.95,GOLD],[.73,.95,PALE]] as const){
   ctx.globalAlpha=outerAlpha*alpha;ctx.fillStyle=color;ctx.beginPath();
   ctx.moveTo(-r*.65,-r*scale);ctx.quadraticCurveTo(r*.72,-r*.72*scale,r*.85,0);
   ctx.quadraticCurveTo(r*.72,r*.72*scale,-r*.65,r*scale);
   ctx.quadraticCurveTo(r*.30,r*.58*scale,r*.28,0);
   ctx.quadraticCurveTo(r*.30,-r*.58*scale,-r*.65,-r*scale);ctx.fill();
  }
  ctx.globalAlpha=outerAlpha;ctx.fillStyle=CYAN;
  for(let i=0;i<7;i++){const f=((clock*5+i/7)%1);ctx.fillRect(-r*(.55+f*1.1),Math.sin(i*2.4)*r*.8,2+3*(1-f),2);}
  ctx.restore();return true;
 }
 if(visual==='ezreal_w'){
  ctx.strokeStyle=GOLD;ctx.lineWidth=r*.34;ctx.beginPath();ctx.ellipse(0,0,r*.82,r*.66,0,0,Math.PI*2);ctx.stroke();
  ctx.strokeStyle=PALE;ctx.lineWidth=2;ctx.beginPath();ctx.ellipse(0,0,r*.61,r*.47,0,-1.7,1.5);ctx.stroke();
  ctx.fillStyle=GOLD;for(let i=0;i<4;i++){const a=clock*8+i*Math.PI/2;ctx.fillRect(Math.cos(a)*r*.82-1.5,Math.sin(a)*r*.68-1.5,3,3);}
  return true;
 }
 const color=visual==='ezreal_e'?GOLD:'#49bfe8';
 ctx.fillStyle=color;ctx.beginPath();ctx.moveTo(r,0);ctx.lineTo(-r*.4,-r*.44);ctx.lineTo(-r*2.3,0);ctx.lineTo(-r*.4,r*.44);ctx.closePath();ctx.fill();
 ctx.fillStyle=visual==='ezreal_e'?PALE:CYAN;ctx.beginPath();ctx.moveTo(r*.95,0);ctx.lineTo(-r*.5,-r*.22);ctx.lineTo(-r*.5,r*.22);ctx.closePath();ctx.fill();
 return true;
}
export function drawEzrealMark(ctx:CanvasRenderingContext2D,x:number,y:number,r:number){
 ctx.save();ctx.translate(x,y-8);
 ctx.strokeStyle=GOLD;ctx.lineWidth=2.5;ctx.beginPath();ctx.ellipse(0,0,r+8,(r+8)*.52,0,.25,Math.PI-.25);ctx.stroke();
 ctx.beginPath();ctx.ellipse(0,0,r+8,(r+8)*.52,0,Math.PI+.25,Math.PI*2-.25);ctx.stroke();
 ctx.fillStyle=PALE;ctx.beginPath();ctx.moveTo(0,-r*.9);ctx.lineTo(5,-r*.9+6);ctx.lineTo(0,-r*.9+12);ctx.lineTo(-5,-r*.9+6);ctx.closePath();ctx.fill();ctx.restore();
}
