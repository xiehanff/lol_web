import type {SnapshotPlayer} from './protocol';
type MeditationState = Pick<SnapshotPlayer,'alive'|'championId'|'skills'|'dashKind'>;
/** A visual-only offset; physical position, shadow and team ring stay grounded. */
export function yiMeditationLift(p:MeditationState,clock:number):number{
  return p.alive&&p.championId==='masteryi'&&!p.dashKind&&p.skills.W.active
    ? 14+Math.sin(clock*2.5)*1.75
    : 0;
}
type ShellLayer='back'|'front';
const textures:Partial<Record<ShellLayer,HTMLCanvasElement>>={};
/** Rasterize the softly feathered shell once; both renderers draw the same
 * immutable texture. No gradient allocations, texture churn or hitbox ring. */
function shellTexture(layer:ShellLayer):HTMLCanvasElement{
  const cached=textures[layer];if(cached)return cached;
  const canvas=document.createElement('canvas');canvas.width=canvas.height=256;
  const g=canvas.getContext('2d')!;
  g.translate(128,128);
  const gradient=g.createRadialGradient(0,0,0,0,0,126);
  const stops:ReadonlyArray<readonly [number,string]>=layer==='back'?
    [[0,'rgba(81,185,106,.23)'],[.54,'rgba(77,190,99,.24)'],[.78,'rgba(78,228,116,.4)'],[.89,'rgba(130,255,159,.55)'],[.95,'rgba(75,228,111,.2)'],[1,'transparent']]:
    [[0,'rgba(124,236,148,.035)'],[.64,'rgba(109,249,138,.06)'],[.82,'rgba(135,255,163,.10)'],[.92,'rgba(173,255,190,.42)'],[.97,'rgba(93,231,135,.15)'],[1,'transparent']];
  for(const [offset,color] of stops)gradient.addColorStop(offset,color);
  g.fillStyle=gradient;g.fillRect(-128,-128,256,256);
  textures[layer]=canvas;return canvas;
}
export function drawYiMeditationShell(ctx:CanvasRenderingContext2D,layer:ShellLayer,x:number,y:number,spriteWidth:number,spriteHeight:number,clock:number):void{
  const w=spriteWidth*.76,h=spriteHeight*1.07;
  ctx.save();ctx.globalAlpha*=.93+Math.sin(clock*2.5)*.07;
  ctx.drawImage(shellTexture(layer),x+(spriteWidth-w)/2,y+(spriteHeight-h)/2,w,h);
  ctx.restore();
}
