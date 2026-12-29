import {drawRosterHeroArt,rosterArtIds} from './rosterHeroArt';
import {drawExpandedHeroArt} from './expandedHeroArt';
import {drawNewHeroArt} from './newHeroArt';
import type { ChampionId, ThemeColorDef } from './protocol';

export type HeroPose = 'death' | 'idle' | 'breathe' | 'walk1' | 'walk2' | 'walk3' | 'walk4' | 'attack' | 'windup' | 'recover' | 'castQ' | 'castW' | 'castWThrust' | 'castE' | 'castR' | 'charge' | 'dashQ' | 'dashW' | 'castE2' | 'recoverR' | 'dashR' | 'roll1' | 'roll2' | 'stagger' | 'spin1' | 'spin2' | 'spin3' | 'spin4' | 'demonIdle' | 'demonWalk1' | 'demonWalk2' | 'demonWalk3' | 'demonWalk4' | 'demonAttack' | 'demonWindup' | 'demonRecover' | 'demonCastQ' | 'demonCastW' | 'demonCastE' | 'demonCastR' | 'demonStagger';
type Pt = [number, number];

// All silhouettes are drawn on a 36×36 integer pixel grid, then enlarged without filtering.
export function drawHeroArt(id: ChampionId, color: ThemeColorDef, pose: HeroPose, flip: boolean, scale: number, empowered=false,bladeGlow=0): HTMLCanvasElement {
  if((rosterArtIds as readonly string[]).includes(id))return drawRosterHeroArt(id,color,pose,flip,scale,empowered,bladeGlow);
  if(['garen','leesin','swain','ahri','lucian'].includes(id))return drawExpandedHeroArt(id,color,pose,flip,scale,empowered);
  if(id!=='vayne'&&id!=='malphite'&&id!=='vi')return drawNewHeroArt(id,color,pose,flip,scale);
  const c = document.createElement('canvas');
  c.width = c.height = 36;
  const g = c.getContext('2d')!;
  const edge = '#111928', dark = '#243044', steel = '#66798f', shine = '#dbe8ef', gold = '#e6b968';
  const body = color.hex, light = color.light, shadow = color.dark;
  const skin = '#e6b799', skinShadow = '#aa756c';
  const rect = (x: number, y: number, w: number, h: number, fill: string) => {
    g.fillStyle = fill; g.fillRect(Math.round(x), Math.round(y), w, h);
  };
  const poly = (pts: Pt[], fill: string) => {
    const minY = Math.floor(Math.min(...pts.map(p => p[1]))), maxY = Math.ceil(Math.max(...pts.map(p => p[1])));
    for (let y = minY; y < maxY; y++) {
      const cuts: number[] = [];
      for (let i = 0; i < pts.length; i++) {
        const a = pts[i], b = pts[(i + 1) % pts.length];
        if ((a[1] <= y + .5 && b[1] > y + .5) || (b[1] <= y + .5 && a[1] > y + .5))
          cuts.push(a[0] + (y + .5 - a[1]) * (b[0] - a[0]) / (b[1] - a[1]));
      }
      cuts.sort((a,b) => a-b);
      for (let i=0;i+1<cuts.length;i+=2) {
        const x=Math.round(cuts[i]), w=Math.round(cuts[i+1])-x;
        if (w>0) rect(x,y,w,1,fill);
      }
    }
  };
  const walking = pose.startsWith('walk');
  const step = ({walk1:-3,walk2:0,walk3:3,walk4:0} as Record<string,number>)[pose] ?? 0;
  const wind = pose === 'windup';
  const attack = pose === 'attack' || pose === 'castQ' || pose === 'castE';
  const dash = pose === 'dashQ' || pose === 'dashR' || pose === 'roll1' || pose === 'roll2';
  const slam = id === 'malphite' && pose === 'castE';
  const charge = pose === 'charge';
  const strong = pose === 'castW' || pose === 'castR';
  const crouch = charge || wind || pose==='stagger' || (id==='vayne' && dash) ? 3 : 0;
  const bob = (pose === 'breathe' || pose === 'walk2' || pose === 'walk4') ? 1 : 0;
  const y = crouch+bob;
  // Legs deform independently rather than sliding an entire still sprite.
  const boot = (x:number, y:number, width:number, front:boolean) => {
    rect(x-1,y-1,width+2,5,edge); rect(x,y,width,3,front?steel:dark); rect(x+1,y,width-1,1,front?shine:steel);
  };

  if (id === 'vayne') {
    // Trailing hooded cloak, dark fabric and colored inner lining.
    const cape = dash ? -4 : pose==='castR'?-5:walking ? -2 - Math.abs(step)/2 : 0;
    poly([[15,11+y],[10,10+y],[5+cape,23],[3+cape,32],[12,29],[18,22]],edge);
    poly([[14,12+y],[10,12+y],[6+cape,23],[5+cape,30],[12,27],[16,22]],'#252938');
    poly([[10,14+y],[7+cape,24],[6+cape,28],[11,25],[14,17+y]],shadow);
    poly([[10,15+y],[8+cape,25],[11,24],[13,17+y]],body);
    if (dash) {
      poly([[11,15],[17,12],[24,16],[29,22],[24,27],[14,27],[7,22]],edge);
      poly([[13,16],[17,14],[23,17],[26,22],[22,25],[14,25],[10,22]],shadow);
      poly([[14,16],[22,17],[24,20],[18,21],[12,19]],body);
      rect(19,16,4,3,skin); rect(22,17,2,1,'#ffe6ad');
      rect(8,24,6,2,steel); rect(25,24,5,2,gold);
      // Three distinct silhouettes give the short tumble a readable rotation.
      if(pose==='roll1'){poly([[8,22],[13,13],[18,12],[18,17],[13,20],[12,26]],edge);rect(13,15,5,3,light);rect(23,23,5,3,steel);}
      if(pose==='roll2'){poly([[14,22],[23,16],[29,15],[31,19],[25,22],[22,28]],edge);rect(24,18,5,2,light);rect(12,24,5,3,steel);}
    } else {
      poly([[13,21+y],[18,21+y],[17+step,29],[18+step,32],[12+step,32],[12+step,29]],edge);
      poly([[18,21+y],[23,21+y],[23-step,28],[26-step,32],[21-step,33],[18-step,28]],edge);
      rect(13+step,26,3,5,dark); rect(20-step,26,3,5,steel);
      boot(12+step,31,5,false); boot(21-step,31,5,true);
      poly([[11,12+y],[21,11+y],[25,15+y],[22,23+y],[13,24+y],[10,19+y]],edge);
      poly([[13,13+y],[21,12+y],[23,16+y],[20,21+y],[14,21+y],[12,18+y]],body);
      poly([[13,14+y],[17,13+y],[17,20+y],[14,21+y]],shadow);
      rect(16,14+y,4,2,light); rect(14,21+y,8,2,gold); rect(17,21+y,3,2,shine);
      // Hood with a visible angled profile and red lenses.
      poly([[11,4+y],[16,1+y],[22,2+y],[26,7+y],[24,13+y],[12,13+y],[10,9+y]],edge);
      poly([[12,5+y],[16,3+y],[21,4+y],[24,8+y],[21,11+y],[13,11+y],[12,8+y]],shadow);
      poly([[13,5+y],[16,3+y],[21,4+y],[23,7+y],[17,6+y],[14,8+y]],body);
      rect(15,7+y,8,4,skin); rect(15,7+y,8,2,'#471e32'); rect(16,7+y,3,1,'#ff6276'); rect(20,7+y,3,1,'#ff6276');
      rect(18,10+y,4,1,skinShadow); rect(16,12+y,6,2,dark); rect(13,6+y,2,3,light); rect(20,14+y,2,3,steel);
      // Crossbow: stock, metallic bow arms and gold nock, rotated by pose via location.
      const ax = wind ? 19 : pose==='castE'?26:attack ? 24 : pose==='recover'?20:22;
      const ay = (pose==='castR'?9:pose==='castE'?13:strong?12:attack?15:20)+y;
      poly([[12,15+y],[17,16+y],[ax+3,ay-2],[ax+4,ay+2],[18,20+y],[13,19+y]],edge);
      rect(ax-1,ay-2,8,4,edge); rect(ax,ay-1,8,2,steel); rect(ax+4,ay-1,4,1,shine);
      poly([[ax+5,ay],[ax+2,ay-7],[ax+5,ay-6],[ax+8,ay],[ax+5,ay+6],[ax+2,ay+7]],edge);
      poly([[ax+5,ay],[ax+3,ay-5],[ax+6,ay-3],[ax+7,ay],[ax+6,ay+3],[ax+3,ay+5]],gold);
      rect(ax+1,ay,9,1,attack?'#fff4ce':shine);
      if(pose==='castE'){rect(ax-2,ay-3,9,2,gold);rect(ax-1,ay+2,9,2,gold);rect(ax+6,ay-1,4,3,shine);}
      if(pose==='castR'){rect(11,5+y,3,6,light);poly([[7,14],[4,24],[10,22],[13,15]],body);rect(16,6+y,7,1,'#ffb2a9');}
    }
  } else if (id === 'malphite') {
    const forward = dash ? 4 : attack ? 4 : wind ? -2 : pose==='recover'?-1:0;
    const stone = (pts:Pt[], inner:Pt[], hi:Pt[], darkFill='#53677a') => {poly(pts,edge);poly(inner,darkFill);poly(hi,'#899ba7');};
    stone([[8,22+y],[15,21+y],[17+step,30],[15+step,34],[6+step,34],[5+step,30]],[[9,23+y],[14,23+y],[15+step,30],[13+step,32],[7+step,32],[7+step,30]],[[9,24+y],[13,24+y],[12+step,29],[8+step,30]]);
    stone([[19,22+y],[27,22+y],[30-step,31],[29-step,34],[20-step,34],[18-step,31]],[[21,23+y],[26,24+y],[28-step,31],[27-step,32],[21-step,32],[20-step,30]],[[22,24+y],[25,25+y],[26-step,29],[22-step,29]]);
    stone([[8+forward,10+y],[15+forward,7+y],[24+forward,8+y],[30,16+y],[25,26+y],[12,26+y],[5,18+y]],[[10+forward,11+y],[16+forward,9+y],[23,10+y],[28,16+y],[24,24+y],[13,24+y],[8,18+y]],[[12,12+y],[18,10+y],[21,14+y],[17,19+y],[11,17+y]],'#586578');
    poly([[15,19+y],[19,17+y],[23,20+y],[21,25+y],[16,24+y]],shadow);
    poly([[17,19+y],[19,18+y],[21,20+y],[19,23+y]],body); rect(18,20+y,2,2,light);
    // Craggy asymmetrical shoulders, fissures and rock fists.
    const raise = slam ? 6 : pose==='castR'?-3:strong ? -4 : attack ? -2 : pose==='windup'?-3:walking?step*.55:0;
    stone([[1,10+y+raise],[7,5+y+raise],[12,7+y+raise],[14,14+y],[10,23+y],[2,23+y],[0,17+y]],[[2,12+y+raise],[7,7+y+raise],[11,9+y+raise],[12,14+y],[8,21+y],[3,20+y],[2,17+y]],[[3,12+y+raise],[7,8+y+raise],[10,10+y+raise],[7,14+y+raise]],'#48586b');
    poly([[5,9+y+raise],[7,8+y+raise],[9,11+y+raise],[7,13+y+raise]],body);
    const fx=attack||dash?3:wind?-4:0, fy=slam?7:attack?4:raise;
    stone([[24+fx,7+y+fy],[31+fx,5+y+fy],[35+fx,11+y+fy],[35+fx,22+y+fy],[27+fx,25+y+fy],[23+fx,19+y+fy]],[[25+fx,9+y+fy],[31+fx,7+y+fy],[33+fx,12+y+fy],[33+fx,20+y+fy],[28+fx,23+y+fy],[25+fx,18+y+fy]],[[28+fx,10+y+fy],[31+fx,8+y+fy],[33+fx,12+y+fy],[29+fx,15+y+fy]],'#67788a');
    rect(30+fx,15+y+fy,2,5,shadow);rect(11,17+y,3,1,edge);rect(24,13+y,2,3,edge);rect(15,23+y,2,2,light); rect(30+fx,16+y+fy,1,3,light);
    stone([[12+forward,5+y],[18+forward,1+y],[24+forward,5+y],[25+forward,13+y],[20+forward,17+y],[13+forward,13+y]],[[14+forward,6+y],[18+forward,3+y],[22+forward,6+y],[23+forward,12+y],[19+forward,15+y],[15+forward,12+y]],[[15+forward,6+y],[18+forward,4+y],[21+forward,6+y],[18+forward,9+y]],'#536374');
    rect(16+forward,9+y,7,3,edge);rect(17+forward,10+y,2,1,light);rect(21+forward,10+y,2,1,light);
    // A basic strike extends the stone fist horizontally, instead of simply
    // bobbing the idle shoulder. The renderer adds directional follow-through.
    if(pose==='attack'){
      poly([[23,14],[28,12],[33,13],[35,15],[35,22],[31,25],[25,23],[21,19]],edge);
      poly([[24,15],[28,14],[32,15],[34,17],[33,22],[30,23],[25,21]],'#67788a');
      poly([[27,15],[32,15],[34,17],[31,19],[26,18]],'#a1b1bb');
      rect(31,19,2,3,light);
    }
    if(slam){rect(4,30,9,2,'#b7c5cf');rect(26,30,9,2,'#b7c5cf');}
    if(pose==='castQ'){rect(29,12+y,5,4,light);rect(30,11+y,3,6,shine);}
    if(pose==='castR'||dash){rect(3,18,4,2,body);rect(1,21,6,2,light);}
  } else {
    // Vi: warm copper hextech gauntlets, distinctive pink hair and fitted armor.
    const lean=dash?3:attack?3:wind?-2:charge?2:pose==='recover'?-1:0;
    poly([[13,21+y],[18,21+y],[16+step,30],[18+step,33],[11+step,33],[10+step,30]],edge);
    poly([[19,20+y],[24,21+y],[25-step,30],[27-step,33],[20-step,33],[19-step,29]],edge);
    rect(13+step,25,3,6,dark);rect(21-step,25,3,6,steel);boot(11+step,31,6,false);boot(20-step,31,7,true);
    poly([[12+lean,10+y],[21+lean,10+y],[25+lean,16+y],[22,24+y],[13,24+y],[9,17+y]],edge);
    poly([[13+lean,12+y],[20+lean,12+y],[23,16+y],[20,22+y],[14,22+y],[12,17+y]],dark);
    poly([[13+lean,12+y],[17+lean,13+y],[20,21+y],[15,20+y]],body);rect(19,14+y,3,3,light);rect(14,21+y,7,2,gold);
    poly([[12+lean,4+y],[15+lean,1+y],[23+lean,2+y],[26+lean,7+y],[23+lean,13+y],[13+lean,12+y]],edge);
    poly([[13+lean,4+y],[17+lean,2+y],[22+lean,3+y],[24+lean,6+y],[14+lean,7+y]],'#c94b83');
    poly([[14+lean,4+y],[18+lean,2+y],[22+lean,3+y],[20+lean,5+y],[15+lean,6+y]],'#fa92b9');
    rect(15+lean,7+y,8,5,skin);rect(15+lean,7+y,2,4,skinShadow);rect(20+lean,8+y,3,1,edge);rect(19+lean,11+y,3,1,skinShadow);
    const glove=(x:number,gy:number,w:number, h:number,front:boolean)=>{
      poly([[x+2,gy],[x+w-3,gy],[x+w,gy+3],[x+w,gy+h-2],[x+w-2,gy+h],[x+2,gy+h],[x,gy+h-3],[x,gy+3]],edge);
      rect(x+2,gy+2,w-4,h-4,front?'#906e46':'#645147');rect(x+2,gy+2,w-4,3,gold);
      rect(x+3,gy+5,w-6,h-8,body);rect(x+3,gy+5,w-6,2,light);
      rect(x+w-4,gy+4,2,h-8,steel);if(h>10)rect(x+w-4,gy+5,1,h-10,shine);
      rect(x+3,gy+h-3,w-6,1,dark);rect(x+3,gy+3,2,1,shine);rect(x+w-4,gy+h-4,2,2,gold);
    };
    glove(charge?5:walking?4+step:4, charge?12:15+y-(walking?step:0),11,13,false);
    const punch=dash||attack;const gx=punch?25:wind?17:charge?19:23;const gy=pose==='dashR'?6:pose==='castE'?10:punch?13:wind?10:strong?8:charge?10:16+y+(walking?step:0);
    if(pose==='attack'){
      // Extend forearm and rotate the oversized gauntlet into a straight punch.
      poly([[20,15],[26,14],[30,16],[30,21],[23,21],[20,19]],edge);
      rect(21,16,6,3,steel);glove(24,12,12,10,true);
    }else glove(gx,gy,11,15,true);
    if (charge||strong||pose==='castE') {rect(gx+2,gy+4,6,2,'#e7ffff');rect(gx+4,gy+2,2,6,'#e7ffff');}
  }
  const out=document.createElement('canvas');out.width=out.height=Math.round(36*scale);
  const ctx=out.getContext('2d')!;ctx.imageSmoothingEnabled=false;
  if(flip){ctx.translate(out.width,0);ctx.scale(-1,1);}
  ctx.drawImage(c,0,0,out.width,out.height);
  return out;
}
