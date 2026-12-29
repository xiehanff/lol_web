import type { GameRenderer } from './renderer';
import type { SnapshotProjectile, SnapshotZone } from './protocol';

const TAU=Math.PI*2;
const clamp01=(n:number)=>Math.max(0,Math.min(1,n));
type Point=[number,number];
const point=(r:number,a:number):Point=>[Math.cos(a)*r,Math.sin(a)*r];

function path(ctx:CanvasRenderingContext2D,pts:readonly Point[]){
  ctx.beginPath();ctx.moveTo(...pts[0]);for(const p of pts.slice(1))ctx.lineTo(...p);ctx.closePath();
}
function facet(ctx:CanvasRenderingContext2D,pts:readonly Point[],fill:string,edge?:string,width=1){
  path(ctx,pts);ctx.fillStyle=fill;ctx.fill();
  if(edge){ctx.strokeStyle=edge;ctx.lineWidth=width;ctx.stroke();}
}
function ring(ctx:CanvasRenderingContext2D,r:number,color:string,width:number,start=0,end=TAU){
  ctx.beginPath();ctx.arc(0,0,r,start,end);
  ctx.strokeStyle=color;ctx.lineWidth=width;ctx.stroke();
}
function disc(ctx:CanvasRenderingContext2D,r:number,fill:string|CanvasGradient,x=0,y=0){
  ctx.beginPath();ctx.arc(x,y,r,0,TAU);ctx.fillStyle=fill;ctx.fill();
}

/**
 * Veigar's Primordial Burst has a bright, exact collision core. Its bigger
 * silhouette is an explicitly translucent corona, runes and a tapered wake;
 * these decorations are not an enlarged solid hit area.
 * Caller has already translated to the projectile and rotated toward travel.
 */
export function drawVeigarProjectile(ctx:CanvasRenderingContext2D,p:SnapshotProjectile,clock=0):boolean{
  if(p.visual!=='veigar_r')return false;
  const r=Math.max(.5,p.radius),a=clock*3.6;
  ctx.save();

  // Broad but fading arcane wake; the thin bright strand is a visual trail,
  // not a second projectile. Its outer ends stay transparent.
  const wake=ctx.createLinearGradient(-r*5.6,0,r*.4,0);
  wake.addColorStop(0,'rgba(120,50,195,0)');wake.addColorStop(.42,'rgba(117,49,193,.17)');
  wake.addColorStop(.82,'rgba(167,76,236,.45)');wake.addColorStop(1,'rgba(243,153,255,.25)');
  ctx.beginPath();ctx.moveTo(-r*5.6,0);
  ctx.bezierCurveTo(-r*3.8,-r*.23,-r*2.2,-r*1.55,-r*.2,-r*1.2);
  ctx.bezierCurveTo(r*.4,-r*.7,r*.4,r*.7,-r*.2,r*1.2);
  ctx.bezierCurveTo(-r*2.2,r*1.55,-r*3.8,r*.23,-r*5.6,0);
  ctx.closePath();ctx.fillStyle=wake;ctx.fill();
  ctx.strokeStyle='rgba(222,129,251,.62)';ctx.lineWidth=Math.max(1,r*.10);
  for(const side of [-1,1]){
    ctx.beginPath();ctx.moveTo(-r*4.3,side*r*.15);
    ctx.quadraticCurveTo(-r*2.2,side*(r*.38+Math.sin(a)*r*.18),-r*.65,side*r*.76);ctx.stroke();
  }
  for(let i=0;i<5;i++){
    const phase=(clock*1.4+i/5)%1;
    const size=r*(.18-.09*phase),x=-r*(1.2+4.0*phase);
    const y=Math.sin(a*1.9+i*2.1)*r*(.65-.5*phase);
    ctx.globalAlpha=(1-phase)*.72;
    facet(ctx,[[x-size,y],[x,y-size],[x+size,y],[x,y+size]],i%2?'#f3caff':'#a76ae9');
  }
  ctx.globalAlpha=1;

  // A visible, enlarged magical atmosphere surrounding the exact radius.
  const outer=r*(2.24+.09*Math.sin(a));
  const corona=ctx.createRadialGradient(0,0,r*.78,0,0,outer);
  corona.addColorStop(0,'rgba(199,111,249,.52)');corona.addColorStop(.45,'rgba(151,65,235,.27)');
  corona.addColorStop(.76,'rgba(101,48,183,.13)');corona.addColorStop(1,'rgba(113,46,181,0)');
  disc(ctx,outer,corona);
  ctx.save();ctx.rotate(a);
  ring(ctx,r*1.5,'rgba(238,171,255,.52)',Math.max(1,r*.11),.1,Math.PI*.94);
  ring(ctx,r*1.5,'rgba(238,171,255,.52)',Math.max(1,r*.11),Math.PI+ .1,Math.PI*1.94);
  ring(ctx,r*2.08,'rgba(157,107,234,.48)',Math.max(.7,r*.07),.42,1.5);
  ring(ctx,r*2.08,'rgba(157,107,234,.48)',Math.max(.7,r*.07),Math.PI+.42,Math.PI+1.5);
  for(let i=0;i<6;i++){
    const theta=i*TAU/6,[x,y]=point(r*1.90,theta),s=r*.14;
    ctx.globalAlpha=.55+.25*Math.sin(a+i);
    facet(ctx,[[x-s,y],[x,y-s],[x+s,y],[x,y+s]],'#f8cfff');
  }
  ctx.restore();

  // Actual collision core: opaque color, bounded inside p.radius.
  const core=ctx.createRadialGradient(-r*.32,-r*.37,r*.04,0,0,r);
  core.addColorStop(0,'#f6d6ff');core.addColorStop(.23,'#b96bf3');
  core.addColorStop(.56,'#7241bd');core.addColorStop(1,'#211237');
  disc(ctx,r*.98,core);
  ring(ctx,r*.92,'#e7b3ff',Math.max(1,r*.14));
  // Angular fractured surface and luminous four-point nucleus.
  ctx.save();ctx.rotate(-a*.45);
  for(let i=0;i<6;i++){
    const t=i*TAU/6,pa=point(r*.65,t),pb=point(r*.84,t+.25),pc=point(r*.65,t+.55);
    facet(ctx,[[0,0],pa,pb,pc],i%2?'rgba(225,136,255,.33)':'rgba(25,10,52,.42)');
  }
  const star:Point[]=[];
  for(let i=0;i<8;i++)star.push(point(r*(i%2?.17:.52),i*Math.PI/4));
  facet(ctx,star,'#ffe9ff');
  ctx.restore();
  disc(ctx,r*.12,'#fff7fe',-r*.08,-r*.10);
  ctx.restore();
  return true;
}

/** Each pillar's base is physically on the cage perimeter; vertical height
 * and rail above that footprint are orthographic artwork, not extra danger.
 */
function pillar(ctx:CanvasRenderingContext2D,x:number,y:number,w:number,h:number,warning:boolean,alpha:number){
  ctx.save();ctx.translate(x,y);ctx.globalAlpha=alpha;
  if(warning){
    ctx.strokeStyle='#d7b7ff';ctx.lineWidth=1.2;ctx.setLineDash([3,3]);
    ctx.beginPath();ctx.moveTo(-w*.63,0);ctx.lineTo(-w*.45,-h);ctx.lineTo(0,-h-w*.45);
    ctx.lineTo(w*.45,-h);ctx.lineTo(w*.63,0);ctx.stroke();ctx.setLineDash([]);
    facet(ctx,[[-w,0],[0,-w*.38],[w,0],[0,w*.38]],'rgba(130,70,193,.16)','#d8baff');
    ctx.restore();return;
  }
  // Base, stone shaft, inset crystal channel, crown and tiny highlight.
  facet(ctx,[[-w,1],[0,-w*.42],[w,1],[w*.8,w*.37],[0,w*.65],[-w*.8,w*.37]],'#352047','#a36bd6',1.4);
  facet(ctx,[[-w*.6,0],[-w*.45,-h*.72],[0,-h*.9],[w*.45,-h*.72],[w*.6,0]],'#291b3c','#ab7ed6');
  facet(ctx,[[0,-h*.85],[w*.45,-h*.72],[w*.6,0],[0,-w*.16]],'#594079','#9970c4');
  facet(ctx,[[-w*.19,-h*.16],[-w*.16,-h*.69],[0,-h*.78],[w*.16,-h*.69],[w*.19,-h*.16],[0,-h*.25]],'#b679ee');
  facet(ctx,[[0,-h-w*.75],[-w*.72,-h*.77],[0,-h*.59],[w*.72,-h*.77]],'#d5a0ff','#f5caff',1.1);
  facet(ctx,[[0,-h-w*.46],[-w*.36,-h*.76],[0,-h*.66],[w*.36,-h*.76]],'#f2d1ff');
  ctx.fillStyle='#edc1ff';ctx.fillRect(-w*.06,-h*.64,Math.max(1,w*.12),h*.25);
  ctx.restore();
}

function rail(ctx:CanvasRenderingContext2D,r:number,h:number,clock:number){
  ctx.save();ctx.translate(0,-h*.72);
  ring(ctx,r,'rgba(42,20,65,.93)',6);
  ring(ctx,r,'#a477e6',3.8);
  ring(ctx,r,'rgba(241,195,255,.88)',1.3);
  // Moving chain links are tangent to a circle, never chords cutting through
  // the safe center. The dim upper rail is always continuous beneath them.
  const links=Math.min(64,Math.max(22,Math.round(TAU*r/18)));
  for(let i=0;i<links;i++){
    const a=i*TAU/links + (clock*.42)%(TAU/links),[x,y]=point(r,a);
    ctx.save();ctx.translate(x,y);ctx.rotate(a+Math.PI/2);
    ctx.strokeStyle=i%3===0?'#f6d3ff':'rgba(188,126,240,.9)';
    ctx.lineWidth=1.7;ctx.beginPath();ctx.ellipse(0,0,6,3.0,i%2?.26:-.26,0,TAU);ctx.stroke();
    ctx.restore();
  }
  ring(ctx,r,'#f7ccff',2.4,clock*1.9,clock*1.9+.32);
  ring(ctx,r,'#f7ccff',2.4,clock*1.9+Math.PI,clock*1.9+Math.PI+.32);
  ctx.restore();
}

/**
 * E's arming and live phases come exclusively from the zone snapshot. There
 * is no disk fill: only the authoritative circular rim is a control barrier.
 */
export function drawVeigarZone(owner:GameRenderer,ctx:CanvasRenderingContext2D,z:SnapshotZone):boolean{
  const warning=z.visual==='veigar_e_warning';
  if(!warning&&z.visual!=='veigar_e_cage')return false;
  const r=z.radius;
  if(r<=0)return true;
  const t=clamp01(z.duration>0?z.remaining/z.duration:0),clock=owner.animClock;
  const progress=1-t,grow=progress*progress*(3-2*progress);
  const w=Math.min(10,Math.max(5,r*.075)),height=Math.max(15,Math.min(41,r*.32));
  const h=warning?height*(.12+.72*grow):height;
  const posts=12;

  ctx.save();ctx.translate(z.x,z.y);
  if(warning){
    // Dashed rune circle: precise location, no live-solid fence or filled AoE.
    ctx.setLineDash([7,7]);ctx.lineDashOffset=-clock*16;
    ring(ctx,r,'rgba(203,157,255,.67)',2);ctx.setLineDash([]);ctx.lineDashOffset=0;
    ring(ctx,r,'#f5d9ff',2.4,-Math.PI/2,-Math.PI/2+TAU*progress);
  }else{
    // Narrow, high-contrast footprint at the actual collision centerline.
    ring(ctx,r,'rgba(56,23,92,.88)',8);
    ring(ctx,r,'#a063dc',4);
    ring(ctx,r,'#ecd0ff',1.4);
    rail(ctx,r,h,clock);
    // Dim violet sparks orbit the existing authoritative rim footprint.
    for(let i=0;i<12;i++){const a=i*TAU/12+clock*.35,[x,y]=point(r,a);ctx.fillStyle=i%2?'#f6d3ff':'#ae75ff';ctx.fillRect(x-1.5,y-2,3,4);}
    // A small countdown perimeter outside the main bright line; never fills
    // the circle (center remains entirely walkable and visually open).
    ring(ctx,r+5,'rgba(209,166,251,.58)',1.4,-Math.PI/2,-Math.PI/2+TAU*t);
  }

  const positions=Array.from({length:posts},(_,i)=>point(r,i*TAU/posts-Math.PI/2));
  positions.sort((a,b)=>a[1]-b[1]); // back-row pillars before foreground
  for(const [x,y] of positions){
    const alpha=warning?.36+.42*grow:1;
    pillar(ctx,x,y,w,h,warning,alpha);
  }
  ctx.restore();
  return true;
}
