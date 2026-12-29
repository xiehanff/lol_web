import type {HeroPose} from './heroArt';
import type {ThemeColorDef} from './protocol';
import {pixelCanvas,motion,upscale} from './newHeroArt';
import {missfortune,jinx} from './rosterMarksmenArt';
import {tryndamere,pantheon,masteryi,leona} from './rosterFightersArt';
import {akali} from './akaliArt';
import {braum} from './braumArt';
import {morgana} from './morganaArt';
import {syndra,veigar,maokai} from './rosterMagesArt';

export const rosterArtIds=['missfortune','jinx','tryndamere','pantheon','syndra','veigar','akali','masteryi','maokai','leona','morgana','braum'] as const;

/** Additional death frames are visual only; caller owns corpse lifetime. */
export function drawRosterHeroArt(id:string,color:ThemeColorDef,pose:HeroPose|'dead'|'death',flip:boolean,scale:number,empowered=false,bladeGlow=0):HTMLCanvasElement{
  const {canvas,pixels}=pixelCanvas(),dead=pose==='dead'||pose==='death';
  const state=motion(dead?'stagger':pose);
  switch(id){
    case 'missfortune':missfortune(pixels,color,state,empowered);break;
    case 'jinx':jinx(pixels,color,state,empowered);break;
    case 'tryndamere':tryndamere(pixels,color,state,empowered);break;
    case 'pantheon':pantheon(pixels,color,state,empowered);break;
    case 'syndra':syndra(pixels,color,state,empowered);break;
    case 'veigar':veigar(pixels,color,state,empowered);break;
    case 'akali':akali(pixels,color,state,empowered);break;
    case 'masteryi':masteryi(pixels,color,state,empowered,bladeGlow);break;
    case 'maokai':maokai(pixels,color,state,empowered);break;
    case 'morgana':morgana(pixels,color,state,empowered);break;
    case 'braum':braum(pixels,color,state,empowered);break;
    case 'leona':leona(pixels,color,state,empowered);break;
    default:throw new Error('Unsupported roster art: '+id);
  }
  if(!dead)return upscale(canvas,flip,scale);
  const fallen=pixelCanvas().canvas,ctx=fallen.getContext('2d')!;
  ctx.imageSmoothingEnabled=false;ctx.globalAlpha=.72;
  ctx.translate(18,21);ctx.rotate(-Math.PI/2);ctx.scale(.78,.78);ctx.drawImage(canvas,-18,-18);
  return upscale(fallen,flip,scale);
}
