import {ART_DIRECTIONS,directionOf,type ArtDirection} from './heroArtFrames';
import type {HeroPose} from './heroArt';
import type {SnapshotPlayer} from './protocol';

const TAU=2*Math.PI;
export const SPIN_FRAMES=['spin1','spin2','spin3','spin4','spin5','spin6','spin7','spin8'] as const;
type SpinFrame=typeof SPIN_FRAMES[number];
const heading=(direction:ArtDirection)=>Math.PI/2-ART_DIRECTIONS.indexOf(direction)*Math.PI/2;
const clamp=(t:number)=>Math.max(0,Math.min(1,t));
/** Eight key frames assembled from the authored E and attack poses. Both
 * atlas paths use this selection; the real blade and torso turn together. */
export function spinAtlasFrame(pose:HeroPose,direction:ArtDirection):{pose:HeroPose;direction:ArtDirection}{
  const step=SPIN_FRAMES.indexOf(pose as SpinFrame);
  if(step<0)return {pose,direction};
  const row=(ART_DIRECTIONS.indexOf(direction)+Math.floor(step/2))%4;
  return {pose:step%2?'attack':'castE',direction:ART_DIRECTIONS[row]};
}
export interface SwordSpin{pose:SpinFrame;direction:ArtDirection;angle:number;radius:number;strength:number;champion:'garen'|'tryndamere'}
export function swordSpin(p:SnapshotPlayer,clock:number):SwordSpin|undefined{
  if(!p.alive||p.trainingDummy)return;
  const garen=p.championId==='garen'&&p.skills.E.active&&!p.dashKind;
  const trynd=p.championId==='tryndamere'&&p.dashKind==='hero_dash'&&p.tryndESpin===true;
  if(!garen&&!trynd)return;
  // Garen's rotation direction stays independent of movement inputs. Trynd's
  // single revolution spans his authoritative dash, not a speculative timer.
  const direction=garen?'down':directionOf(p.dashAngle??p.facing),t=clamp(p.dashProgress??0);
  const turns=garen?clock*2.8:t;
  const index=Math.floor(turns*8)%8;
  return {pose:SPIN_FRAMES[(index+8)%8],direction,angle:heading(direction)-turns*TAU,
    radius:garen?Math.min(91,(p.skills.E.geometry?.range??105)*.87):75,
    strength:garen?1:.75+.25*Math.sin(Math.PI*t),champion:garen?'garen':'tryndamere'};
}

/** Tapered, perspective-projected sword motion blur, at waist rather than
 * foot height. Two feathered passes and a handful of connected sparks,
 * never a full collision-radius ring. Constant work per visible actor. */
export function drawSwordSpinTrail(ctx:CanvasRenderingContext2D,spin:SwordSpin,x:number,y:number,z=0):void{
  const r=spin.radius,a=spin.angle,red=spin.champion==='tryndamere';
  const point=(angle:number,rad:number)=>[Math.cos(angle)*rad,Math.sin(angle)*rad*.48] as const;
  ctx.save();ctx.translate(x,y-32-z);
  for(const [width,opacity,color] of [[15,.23,red?'#c4492f':'#c68c47'],[9,.43,red?'#ee8654':'#f3cc7b'],[3,.72,red?'#ffd19b':'#fff4c8']] as const){
    ctx.fillStyle=color;ctx.globalAlpha=spin.strength*opacity;
    ctx.beginPath();
    const n=12;
    for(let i=0;i<=n;i++){
      const u=i/n,angle=a+u*Math.PI*1.18,taper=Math.sin(Math.PI*u)*width;
      const p=point(angle,r-4-u*17+taper);
      if(i===0)ctx.moveTo(...p);else ctx.lineTo(...p);
    }
    for(let i=n;i>=0;i--){
      const u=i/n,angle=a+u*Math.PI*1.18,taper=Math.sin(Math.PI*u)*width;
      ctx.lineTo(...point(angle,r-4-u*17-taper));
    }
    ctx.closePath();ctx.fill();
  }
  for(let i=0;i<7;i++){
    const u=(i+.3)/7,angle=a+u*Math.PI*1.3,p=point(angle,r+(i%2?3:-6)-u*15);
    ctx.save();ctx.translate(...p);ctx.rotate(angle-Math.PI/2);
    ctx.fillStyle=i%2?(red?'#ed8c53':'#efb56e'):'#fff0ca';
    ctx.globalAlpha=spin.strength*(.86-.58*u);ctx.beginPath();
    ctx.moveTo(-6-5*u,0);ctx.lineTo(0,-2);ctx.lineTo(3,0);ctx.lineTo(0,2);ctx.closePath();ctx.fill();ctx.restore();
  }
  ctx.restore();
}
