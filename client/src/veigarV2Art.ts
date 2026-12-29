import type {SnapshotProjectile,SnapshotZone} from './protocol';
import type {ActiveVfx} from './renderer';
const LIGHT='#f0d4ff',CORE='#b580ff',DARK='#39245f',tau=Math.PI*2;
const clamp=(n:number)=>Math.max(0,Math.min(1,n));
function circle(ctx:CanvasRenderingContext2D,r:number){ctx.beginPath();ctx.arc(0,0,r,0,tau);}
function rune(ctx:CanvasRenderingContext2D,x:number,y:number,r:number){
 ctx.beginPath();ctx.moveTo(x,y-r);ctx.lineTo(x+r,y);ctx.lineTo(x,y+r);ctx.lineTo(x-r,y);ctx.closePath();
}
export function drawVeigarV2Q(ctx:CanvasRenderingContext2D,p:SnapshotProjectile,clock:number):boolean{
 if(p.visual!=='veigar_q')return false;const r=p.radius;if(!(r>0))return true;
 ctx.save();ctx.fillStyle='rgba(146,86,220,.33)';ctx.beginPath();ctx.moveTo(-r*3,0);ctx.lineTo(0,-r*.7);ctx.lineTo(0,r*.7);ctx.closePath();ctx.fill();
 circle(ctx,r);ctx.fillStyle=DARK;ctx.fill();ctx.strokeStyle=CORE;ctx.lineWidth=1.5;ctx.stroke();ctx.clip();
 ctx.rotate(clock*8);ctx.strokeStyle=LIGHT;ctx.lineWidth=1.5;rune(ctx,0,0,r*.83);ctx.stroke();
 ctx.fillStyle=LIGHT;rune(ctx,0,0,r*.37);ctx.fill();ctx.restore();return true;
}
/** W's meteor uses server delay and boundary. Warning ring never deals damage. */
export function drawVeigarV2Meteor(ctx:CanvasRenderingContext2D,z:SnapshotZone,clock:number):boolean{
 if(z.visual!=='veigar_w_warning')return false;const r=z.radius;if(!(r>0))return true;
 const progress=1-(z.duration>0?clamp(z.remaining/z.duration):0);ctx.save();ctx.translate(z.x,z.y);
 ctx.strokeStyle=CORE;ctx.lineWidth=2;ctx.fillStyle='rgba(115,60,175,.12)';circle(ctx,r);ctx.fill();ctx.setLineDash([6,6]);ctx.stroke();ctx.setLineDash([]);
 ctx.strokeStyle=LIGHT;ctx.lineWidth=3;ctx.beginPath();ctx.arc(0,0,r,-Math.PI/2,-Math.PI/2+tau*progress);ctx.stroke();
 for(let i=0;i<6;i++){const a=i*tau/6;ctx.fillStyle=CORE;rune(ctx,Math.cos(a)*r*.78,Math.sin(a)*r*.78,3);ctx.fill();}
 // Descending crystal body is purely decorative above the actual footprint.
 const h=120*(1-progress),size=Math.min(17,r*.28);
 ctx.save();ctx.translate(0,-h);ctx.rotate(clock*2);
 ctx.fillStyle=DARK;rune(ctx,0,0,size);ctx.fill();ctx.strokeStyle=CORE;ctx.lineWidth=2;ctx.stroke();
 ctx.fillStyle=LIGHT;rune(ctx,0,0,size*.45);ctx.fill();ctx.restore();
 ctx.strokeStyle='rgba(209,174,255,.5)';ctx.setLineDash([4,4]);ctx.beginPath();ctx.moveTo(0,-h);ctx.lineTo(0,0);ctx.stroke();ctx.restore();return true;
}
export function drawVeigarV2Burst(ctx:CanvasRenderingContext2D,v:ActiveVfx,progress:number):boolean{
 if(v.visual!=='veigar_w')return false;const r=v.radius,t=clamp(progress);if(!(r>0))return true;
 ctx.save();ctx.translate(v.x,v.y);ctx.globalAlpha=1-t;
 circle(ctx,r);ctx.fillStyle='rgba(165,92,247,.24)';ctx.fill();ctx.strokeStyle=CORE;ctx.lineWidth=2;ctx.stroke();ctx.clip();
 ctx.strokeStyle=CORE;ctx.lineWidth=8;circle(ctx,r*(.18+.76*t));ctx.stroke();
 ctx.strokeStyle=LIGHT;ctx.lineWidth=2;circle(ctx,r*(.18+.76*t));ctx.stroke();
 for(let i=0;i<14;i++){const a=i*tau/14+t*.4,d=r*(.18+.72*t)*(.7+.3*(i%3)/2);ctx.fillStyle=i%2?CORE:LIGHT;rune(ctx,Math.cos(a)*d,Math.sin(a)*d,Math.max(2,6*(1-t)));ctx.fill();}
 ctx.restore();return true;
}
