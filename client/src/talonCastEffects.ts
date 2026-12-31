import type {ActiveVfx} from './renderer';
import {softDisc} from './skillVisualField';

/** Local fallback if the native impact atlas is unavailable. Blade bodies are
 * handled separately by the authored Talon blade asset, never by this code. */
export function drawTalonCastFallback(ctx:CanvasRenderingContext2D,v:ActiveVfx,progress:number):boolean{
  if(!['talon_q','talon_q_ready','talon_blood','talon_e','talon_r'].includes(v.visual??''))return false;
  const t=Math.max(0,Math.min(1,progress)),fade=1-t;
  const glow=(x:number,y:number,r:number)=>{softDisc(ctx,x,y-35,r,'#77a0cb',.5*fade);softDisc(ctx,x,y-36,r*.42,'#e3f7ff',.65*fade);};
  const r=Math.max(12,Math.min(38,v.radius))*(.75+t*.5);
  if(v.visual==='talon_blood'){
    softDisc(ctx,v.x,v.y-38,r,'#a9233c',.6*fade);
    softDisc(ctx,v.x,v.y-38,r*.4,'#ec405a',.7*fade);return true;
  }
  glow(v.x,v.y,v.visual==='talon_q'?r*1.35:r);
  if(v.visual==='talon_e'&&Number.isFinite(v.x2!+v.y2!))glow(v.x2!,v.y2!,r);
  return true;
}


// Damage can resolve in the same server tick. Keep three authored poses
// legible on the delayed render clock without imposing any combat delay.
export function talonComboPose(art:{normalTick?:number;preQTick?:number;qTick?:number}|undefined,
  qActive:boolean,tick:number):'attack'|'windup'|'castQ'|undefined{
  const q=art?.qTick,normal=art?.normalTick,pre=art?.preQTick;
  if(q===undefined||qActive||tick<q-6||tick>q+6)return undefined;
  const before=pre!==undefined&&pre>=0&&q-pre<=6;
  const qArt=before?Math.max(q,pre+1.5):q;
  if(before&&tick>=pre&&tick<qArt)return 'attack';
  if(tick>=qArt&&tick<qArt+1.5)return 'castQ';
  if(normal!==undefined&&normal>=q&&tick>=Math.max(normal,qArt+1.5)&&tick<qArt+4)return 'attack';
  return undefined;
}
