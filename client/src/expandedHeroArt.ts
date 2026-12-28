import type { HeroPose } from './heroArt';
import type { ThemeColorDef } from './protocol';
import { pixelCanvas, upscale, motion, facet, foot, humanLegs, type Point, type Pixels, type Motion } from './newHeroArt';

// Native 36px raster. Character accents use the player's theme, while a
// fixed material palette keeps weapons and silhouettes recognizable.
const ink = '#111927', steel = '#8e9db1', steelDark = '#3a4c64', silver = '#d7e4ef';
const gold = '#c89e50', paleGold = '#ffdfa0', skin = '#f0c49e', skinShade = '#a96c50';

function facingLegs(p: Pixels, c: ThemeColorDef, m: Motion) {
  humanLegs(p, c, m, 'armor');
}

function sword(p: Pixels, grip: Point, tip: Point, empowered: boolean) {
  const { poly, segment } = p;
  const dx = tip[0] - grip[0], dy = tip[1] - grip[1];
  const len = Math.max(1, Math.hypot(dx, dy));
  const u = dx / len, v = dy / len;
  const side = (t: number, width: number): Point => [grip[0] + u * t - v * width, grip[1] + v * t + u * width];
  const bladeEnd = Math.max(4, len - 4);
  poly([tip, side(bladeEnd, 4), side(3, 3), side(3, -3), side(bladeEnd, -4)], ink);
  poly([side(len - 1, 0), side(bladeEnd, 2), side(4, 2), side(4, -2), side(bladeEnd, -2)], empowered ? '#fff0ae' : silver);
  poly([side(len - 2, 0), side(bladeEnd, 0), side(4, 0), side(4, -2), side(bladeEnd, -2)], empowered ? '#e9b54e' : '#7f9caf');
  segment(side(3, -4), side(3, 4), 4, ink);
  segment(side(3, -3), side(3, 3), 2, gold);
  segment(side(1, 0), side(-3, 0), 3, ink);
  segment(side(1, 0), side(-2, 0), 1, '#876b50');
  segment(side(-3, -1), side(-3, 1), 2, paleGold);
}

function garen(p: Pixels, c: ThemeColorDef, m: Motion, spin: number) {
  const { rect, poly, segment } = p;
  const x = m.lean, y = m.y;
  const cape = m.dash ? -5 : m.walk ? -Math.abs(m.step) : spin ? -2 : 0;
  // Heavy sword-and-board armor, long banner cape, distinct angular pauldrons.
  poly([[12 + x, 11 + y], [18 + x, 14 + y], [18 + x, 27], [12 + cape, 33], [3 + cape, 32], [7 + cape, 24], [7 + x, 13 + y]], ink);
  poly([[10 + x, 13 + y], [16 + x, 15 + y], [16 + x, 25], [11 + cape, 30], [5 + cape, 30], [8 + cape, 23]], c.dark);
  poly([[10 + x, 15 + y], [13 + x, 15 + y], [13 + x, 25], [6 + cape, 30], [9 + cape, 22]], c.hex);
  facingLegs(p, c, m);
  rect(12 + m.step, 25, 4, 4 - m.rearLift, steelDark);
  rect(19 - m.step, 25, 4, 4 - m.frontLift, steel);
  foot(p, 10 + m.step, 31 - m.rearLift, 6, false, steelDark);
  foot(p, 19 - m.step, 31 - m.frontLift, 7, true, steel);
  facet(p, [[10 + x, 11 + y], [22 + x, 11 + y], [26 + x, 17 + y], [24 + x, 24 + y], [12 + x, 25 + y], [8 + x, 18 + y]],
    [[12 + x, 13 + y], [22 + x, 13 + y], [24 + x, 17 + y], [22 + x, 23 + y], [13 + x, 23 + y], [10 + x, 18 + y]],
    [[13 + x, 13 + y], [21 + x, 13 + y], [23 + x, 16 + y], [15 + x, 18 + y]], '#748aa1', silver);
  poly([[13 + x, 17 + y], [18 + x, 14 + y], [22 + x, 18 + y], [18 + x, 22 + y], [14 + x, 21 + y]], c.dark);
  poly([[15 + x, 17 + y], [18 + x, 16 + y], [20 + x, 18 + y], [18 + x, 20 + y], [16 + x, 19 + y]], c.light);
  rect(13 + x, 22 + y, 10, 2, gold); rect(17 + x, 22 + y, 3, 2, paleGold);
  const shoulder = (sx: number, sy: number, back: boolean) => facet(p,
    [[sx, sy + 3], [sx + 2, sy], [sx + 8, sy], [sx + 10, sy + 4], [sx + 7, sy + 8], [sx + 1, sy + 6]],
    [[sx + 1, sy + 3], [sx + 3, sy + 1], [sx + 7, sy + 1], [sx + 9, sy + 4], [sx + 6, sy + 6], [sx + 2, sy + 5]],
    [[sx + 3, sy + 1], [sx + 7, sy + 1], [sx + 8, sy + 3], [sx + 4, sy + 4]], back ? '#667b96' : '#a5b3c9', paleGold);
  shoulder(5 + x, 11 + y, true); shoulder(20 + x, 11 + y, false);
  poly([[13 + x, 4 + y], [16 + x, 1 + y], [22 + x, 2 + y], [25 + x, 6 + y], [25 + x, 12 + y], [20 + x, 14 + y], [13 + x, 11 + y]], ink);
  poly([[14 + x, 5 + y], [17 + x, 3 + y], [22 + x, 3 + y], [24 + x, 6 + y], [23 + x, 11 + y], [19 + x, 12 + y], [14 + x, 10 + y]], '#634935');
  rect(16 + x, 7 + y, 7, 5, skin); rect(16 + x, 7 + y, 2, 4, skinShade);
  rect(19 + x, 3 + y, 4, 3, '#9a7145'); rect(21 + x, 8 + y, 2, 1, '#263245'); rect(19 + x, 11 + y, 3, 1, skinShade);
  // Different hand/weapon paths make windup, impact, guard and spinning attack distinct.
  let grip: Point = [25 + x, 20 + y], tip: Point = [31, 5 + y];
  if (m.wind) { grip = [19, 12 + y]; tip = [6, 3]; }
  else if (m.attack || m.dash) { grip = [24, 16 + y]; tip = [35, 17 + y]; }
  else if (m.recover) { grip = [23, 23]; tip = [34, 28]; }
  else if (m.skill === 'Q') { grip = [24, 13]; tip = [31, 0]; }
  else if (m.skill === 'W') { grip = [25, 17]; tip = [25, 2]; }
  else if (m.skill === 'R') { grip = [22, 13]; tip = [25, 0]; }
  if (m.skill === 'E' || spin) {
    const turns: [Point, Point][] = [[[24, 16], [35, 15]], [[20, 19], [31, 33]], [[13, 19], [0, 19]], [[17, 12], [7, 1]]];
    [grip, tip] = turns[(Math.max(spin, 1) - 1) % turns.length];
    // Four rotational slices, purely local weapon shimmer, not the hit radius.
    const flashes: [Point, Point][] = [[[27, 8], [35, 12]], [[33, 25], [30, 32]], [[2, 25], [0, 19]], [[3, 8], [11, 2]]];
    const f = flashes[(Math.max(spin, 1) - 1) % flashes.length];
    segment(f[0], f[1], 2, paleGold);
  }
  segment([24 + x, 16 + y], grip, 5, ink); segment([24 + x, 16 + y], grip, 3, steel);
  sword(p, grip, tip, m.skill === 'Q' || m.skill === 'R' || !!spin);
  rect(grip[0] - 1, grip[1] - 1, 3, 3, steelDark); rect(grip[0], grip[1], 2, 1, paleGold);
  if (m.skill === 'W') rect(22, 11, 4, 1, paleGold);
}

function leeSin(p: Pixels, c: ThemeColorDef, m: Motion) {
  const { rect, poly, segment } = p;
  const x = m.lean, y = m.y;
  const kick = m.skill === 'R' || m.dash;
  const low = m.skill === 'E';
  const pull = m.wind || m.charge;
  const cloth = '#86434a', bandage = '#eadaca';
  // A bare-chested monk, broad cloth trousers and white hand/ankle wraps.
  poly([[11+x, 21+y], [18+x, 20+y], [17+m.step, 29-m.rearLift], [9+m.step, 31-m.rearLift], [8+m.step, 27]], ink);
  poly([[12+x, 22+y], [16+x, 22+y], [15+m.step, 28-m.rearLift], [10+m.step, 29-m.rearLift], [10+m.step, 26]], cloth);
  rect(10+m.step, 28-m.rearLift, 4, 3, bandage);
  foot(p, 9+m.step, 31-m.rearLift, 6, false, '#a67758');
  if (kick) {
    const knee: Point = [24, 20+y], heel: Point = [33, 14+y];
    segment([20+x, 22+y], knee, 7, ink); segment([20+x, 22+y], knee, 5, cloth);
    segment(knee, heel, 7, ink); segment(knee, heel, 5, c.dark);
    rect(29, 14+y, 4, 4, bandage); rect(32, 12+y, 4, 5, ink);
    rect(32, 13+y, 3, 3, skinShade); rect(33, 13+y, 2, 1, skin);
  } else {
    poly([[19+x, 21+y], [25+x, 21+y], [26-m.step, 29-m.frontLift], [18-m.step, 31-m.frontLift], [18-m.step, 26]], ink);
    poly([[20+x, 22+y], [24+x, 23+y], [24-m.step, 28-m.frontLift], [20-m.step, 29-m.frontLift]], c.hex);
    rect(20-m.step, 28-m.frontLift, 4, 3, bandage);
    foot(p, 19-m.step, 31-m.frontLift, 6, true, '#a67758');
  }
  const torsoDrop = low ? 2 : 0;
  const ty = y + torsoDrop;
  facet(p, [[12+x,12+ty],[21+x,11+ty],[25+x,16+ty],[22+x,23+ty],[13+x,23+ty],[9+x,18+ty]],
    [[13+x,13+ty],[20+x,13+ty],[23+x,16+ty],[21+x,22+ty],[14+x,22+ty],[11+x,18+ty]],
    [[13+x,13+ty],[19+x,13+ty],[21+x,16+ty],[15+x,18+ty]], '#c89169', skin);
  rect(17+x,17+ty,1,4, skinShade); rect(14+x,18+ty,5,1, skinShade);
  rect(14+x,20+ty,6,2, skin); rect(12+x,22+ty,10,3,c.dark); rect(13+x,22+ty,8,1,c.light);
  // Bald scalp, dark crimson blindfold with tied ribbons streaming behind.
  poly([[12+x,5+ty],[16+x,1+ty],[22+x,2+ty],[25+x,6+ty],[24+x,11+ty],[20+x,14+ty],[13+x,12+ty]], ink);
  poly([[14+x,5+ty],[17+x,3+ty],[21+x,4+ty],[23+x,7+ty],[23+x,10+ty],[20+x,12+ty],[14+x,11+ty]], '#d5a07b');
  rect(16+x,4+ty,4,2, skin); rect(21+x,9+ty,2,2, skinShade);
  rect(12+x,7+ty,13,3,'#812b3a'); rect(15+x,7+ty,9,1,'#d66c73');
  const ribbon = m.dash || kick ? -4 : m.walk ? -Math.abs(m.step) : 0;
  poly([[13+x,8+ty],[10+x,8+ty],[4+ribbon,12+ty],[9+ribbon,13+ty],[14+x,10+ty]], '#a33a4c');
  poly([[11+x,10+ty],[7+ribbon,10+ty],[6+ribbon,15+ty],[10+ribbon,14+ty],[14+x,10+ty]], c.hex);
  const hand = (a: Point, b: Point, fist: boolean) => {
    segment(a,b,6,ink); segment(a,b,4,'#c89169');
    rect(b[0]-2,b[1]-2,4,4,bandage); rect(b[0]-1,b[1]-1,fist?4:3,3,skin);
    if (fist) rect(b[0]+1,b[1]-1,1,2,skinShade);
  };
  const rear: Point = [pull?12:8+(m.walk?m.step:0), (m.skill==='W'?12:17)+ty];
  hand([12+x,15+ty],rear,false);
  const front: Point = kick ? [19,11+ty] : low ? [25,28] : m.skill==='W' ? [23,9+ty] :
    m.attack||m.skill==='Q' ? [31,15+ty] : pull ? [23,12+ty] : [25+(m.recover?-2:0),19+ty];
  hand([22+x,15+ty],front,m.attack||m.skill==='Q'||pull);
  if (m.skill === 'Q' || m.skill === 'W') {
    rect(front[0]+1,front[1]-2,3,1,'#ffc98a'); rect(front[0]+2,front[1]+1,2,1,paleGold);
  }
  if (low) { segment([5,31],[10,29],1,paleGold); segment([26,30],[31,32],1,paleGold); }
}

function swain(p: Pixels, c: ThemeColorDef, m: Motion, demon: boolean, flap: boolean) {
  const { rect, poly, segment } = p;
  const x = m.lean, y = m.y;
  const crimson = '#8e2737', hot = '#ff5d68', cloak = '#3b2530', goldDark = '#aa7951';
  // Demonic wings unfurl behind the body during R; no change to feet or collision.
  if (demon || m.skill==='R') {
    const raise = flap ? -2 : 1;
    const left: Point[] = [[17,11+y],[12,5+raise],[3,1+raise],[1,8+raise],[5,15+raise],[2,17+raise],[8,22+raise],[7,27],[15,21]];
    const right: Point[] = [[19,12+y],[24,6+raise],[32,1+raise],[35,4+raise],[34,12+raise],[29,17+raise],[34,19+raise],[28,22+raise],[26,28],[19,21]];
    poly(left,ink); poly(right,ink);
    poly([[15,12],[11,6+raise],[4,3+raise],[3,8+raise],[7,15+raise],[5,17+raise],[10,21+raise],[14,20]],crimson);
    poly([[21,12],[25,7+raise],[32,3+raise],[33,6+raise],[32,12+raise],[27,17+raise],[31,19+raise],[25,22+raise],[22,20]],'#ac3845');
    segment([5,5+raise],[13,17],1,hot); segment([30,6+raise],[24,16],1,hot);
    rect(7,10+raise,2,1,'#eb9cac'); rect(29,10+raise,2,1,'#eb9cac');
  }
  const train = m.dash?-5:m.walk?-Math.abs(m.step):0;
  poly([[10+x,11+y],[23+x,11+y],[27+x,18+y],[29,32],[19+x,29],[12+train,33],[4+train,32],[8+x,20+y]],ink);
  poly([[12+x,13+y],[21+x,13+y],[25+x,18+y],[26,30],[19+x,27],[12+train,31],[6+train,30],[10+x,21+y]],cloak);
  poly([[12+x,15+y],[15+x,14+y],[15+x,24],[11+train,30],[7+train,30],[10+x,20]],c.dark);
  poly([[22+x,13+y],[24+x,18+y],[25,29],[20+x,26],[19+x,22+y]],crimson);
  facingLegs(p,c,m);
  poly([[12+x,12+y],[21+x,11+y],[25+x,16+y],[22+x,24+y],[14+x,24+y],[10+x,18+y]],ink);
  poly([[14+x,13+y],[21+x,13+y],[23+x,17+y],[21+x,22+y],[15+x,22+y],[12+x,18+y]],'#4d3842');
  poly([[12+x,12+y],[16+x,13+y],[19+x,17+y],[17+x,21+y],[15+x,19+y]],c.hex);
  rect(15+x,21+y,7,2,goldDark); rect(18+x,21+y,2,2,paleGold);
  // Silver combed hair, stern half-profile and red admiral collar.
  poly([[12+x,5+y],[15+x,1+y],[22+x,2+y],[25+x,6+y],[24+x,12+y],[19+x,15+y],[13+x,12+y]],ink);
  poly([[13+x,5+y],[16+x,3+y],[21+x,3+y],[24+x,6+y],[23+x,8+y],[16+x,7+y],[14+x,10+y]],'#d9d9dc');
  rect(16+x,7+y,7,5,skin); rect(16+x,7+y,2,4,skinShade); rect(20+x,8+y,2,1,demon?hot:'#573f46');
  rect(19+x,11+y,4,1,skinShade); rect(13+x,12+y,4,3,crimson); rect(21+x,12+y,3,3,crimson);
  rect(10+x,13+y,4,2,goldDark);
  segment([13+x,16+y],[9+(m.walk?m.step:0),21+y],4,ink);
  segment([13+x,16+y],[9+(m.walk?m.step:0),21+y],2,cloak);
  // The glowing oversized raven claw drives attacks/spells; opposite arm remains passive.
  const hand: Point = m.wind?[20,12+y]:m.skill==='W'?[24,6+y]:m.skill==='E'?[31,12+y]:
    m.skill==='R'?[29,9+y]:m.attack||m.skill==='Q'?[29,16+y]:[25,19+y];
  segment([23+x,15+y],hand,6,ink); segment([23+x,15+y],hand,4,demon?'#cd3f4c':crimson);
  const [hx,hy]=hand;
  rect(hx-2,hy-2,5,5,ink); rect(hx-1,hy-1,4,3,hot);
  rect(hx+2,hy-3,2,3,hot); rect(hx+3,hy,2,1,hot); rect(hx+1,hy+2,2,2,'#f29aa7');
  if (m.skill === 'Q') { segment([hx+3,hy],[35,hy-3],1,hot); segment([hx+2,hy+2],[35,hy+4],1,hot); }
  if (m.skill === 'W') {
    poly([[29,4],[34,7],[29,10],[24,7]],ink); poly([[29,5],[33,7],[29,9],[25,7]],hot); rect(29,6,1,2,'#fff7dd');
  }
  if (m.skill === 'E') { segment([hx,hy],[35,hy],2,'#f29aa7'); rect(33,hy-3,1,2,hot); }
}
function foxTail(p: Pixels, root: Point, tip: Point, bend: number, tint: string, shade: string) {
  const dx=tip[0]-root[0], dy=tip[1]-root[1], len=Math.max(1,Math.hypot(dx,dy));
  const nx=-dy/len, ny=dx/len;
  const point=(t:number, w:number):Point=>[root[0]+dx*t+nx*(Math.sin(t*Math.PI)*bend+w),root[1]+dy*t+ny*(Math.sin(t*Math.PI)*bend+w)];
  p.poly([point(0,-1),point(.35,-3),point(.68,-3.2),point(.9,-1.6),tip,point(.9,1.6),point(.68,3.2),point(.35,3),point(0,1)],ink);
  p.poly([point(.06,-.4),point(.35,-2),point(.68,-2.2),point(.9,-.7),point(.96,0),point(.9,.7),point(.68,2.2),point(.35,2),point(.06,.4)],tint);
  p.poly([point(.25,-1),point(.68,-2.1),point(.89,-.6),point(.93,0),point(.69,0.3),point(.28,.3)],'#fff3de');
  p.segment(point(.07,0),point(.30,0),1,shade);
}

function spellOrb(p: Pixels, x: number, y: number, size: number, palette: [string, string, string]) {
  const { rect, poly } = p;
  poly([[x,y-size],[x+size-1,y-size+2],[x+size,y],[x+size-1,y+size-1],[x,y+size],[x-size+1,y+size-1],[x-size,y],[x-size+1,y-size+2]],ink);
  poly([[x,y-size+1],[x+size-1,y],[x,y+size-1],[x-size+1,y]],palette[0]);
  rect(x-1,y-2,3,4,palette[1]); rect(x-1,y-1,2,2,palette[2]);
}

function ahri(p: Pixels, c: ThemeColorDef, m: Motion) {
  const { rect, poly, segment } = p;
  const x=m.lean, y=m.y, tailSwing=m.walk?m.step/2:m.dash?-3:m.skill==='R'?-2:0;
  // Nine independent tails, layered as a fan with staggered cream highlights.
  // They curve toward the rear rather than enlarging the authoritative body.
  const ends: Point[] = [[15,1],[9,2],[4,4],[2,9],[1,15],[2,21],[4,27],[8,31],[14,33]];
  const tint=['#e0d5e1','#ece2df','#e9dce6','#d8cbdc','#e9dce5','#e3d5df','#f2e5df','#e0d3e4','#f4e7e4'];
  ends.forEach(([tx,ty],i)=>{
    const sx=Math.max(1,tx+tailSwing), sy=Math.max(1,Math.min(33,ty+(m.dash?Math.round((14-ty)/5):m.walk?(i%2===0?1:0):0)));
    foxTail(p,[17+x,22+y],[sx,sy],i<4?-1:1,tint[i],c.dark);
  });
  facingLegs(p,c,m);
  const hem = m.dash?-3:0;
  poly([[13+x,13+y],[22+x,12+y],[26+x,17+y],[24+x,22+y],[27+x,27],[20+x,26],[13+x+hem,29],[11+x,25],[13+x,20+y]],ink);
  poly([[14+x,14+y],[21+x,13+y],[24+x,17+y],[22+x,22+y],[24+x,25],[20+x,24],[14+x+hem,26],[13+x,24],[15+x,20+y]],'#e9b0b4');
  poly([[16+x,15+y],[21+x,14+y],[23+x,18+y],[20+x,21+y],[18+x,25],[15+x,24],[16+x,19+y]],c.hex);
  rect(16+x,14+y,4,2,c.light); rect(15+x,21+y,7,2,'#7e394c'); rect(17+x,21+y,2,2,'#f4b1be');
  // Fox ears, midnight hair and cheek marks. No official textures are used.
  poly([[12+x,7+y],[11+x,0+y],[16+x,4+y],[19+x,3+y],[23+x,0+y],[25+x,8+y],[26+x,13+y],[23+x,18+y],[12+x,17+y],[10+x,13+y]],ink);
  poly([[13+x,7+y],[13+x,2+y],[16+x,5+y],[19+x,4+y],[23+x,2+y],[23+x,8+y],[24+x,13+y],[22+x,16+y],[13+x,16+y],[12+x,12+y]],'#534455');
  rect(13+x,3+y,1,3,'#e6b9c3'); rect(23+x,3+y,1,4,'#e6b9c3');
  poly([[15+x,6+y],[19+x,5+y],[23+x,7+y],[24+x,11+y],[21+x,14+y],[15+x,13+y]],skin);
  rect(15+x,7+y,4,3,'#544455'); rect(20+x,9+y,2,1,'#dfb261'); rect(22+x,9+y,2,1,'#dfb261');
  rect(19+x,11+y,2,1,'#c75f68'); rect(22+x,11+y,2,1,'#c75f68'); rect(21+x,13+y,2,1,skinShade);
  segment([13+x,17+y],[10+x,21+y],4,ink); segment([13+x,17+y],[10+x,21+y],2,'#dfc7c7');
  const hand:Point=m.wind?[20,11+y]:m.skill==='Q'||m.attack?[29,17+y]:m.skill==='E'?[29,12+y]:
    m.skill==='W'?[24,10+y]:m.dash?[28,15+y]:[25,19+y];
  segment([22+x,16+y],hand,4,ink); segment([22+x,16+y],hand,2,'#ecd7d6'); rect(hand[0],hand[1]-1,2,3,skin);
  const [hx,hy]=hand, orb: [string,string,string]=['#53bce0','#b8f5fa','#fff8de'];
  if(m.skill==='E'){
    // Pink heart shows the charm cast at a glance.
    rect(29,hy-7,3,3,'#ff7eb0'); rect(33,hy-7,2,3,'#ff7eb0');
    poly([[28,hy-5],[35,hy-5],[32,hy]],'#ff7eb0');
  }else if(m.skill==='W'){
    spellOrb(p,29,8,3,['#75cafa','#c4efff','#fff8de']);
    spellOrb(p,31,18,3,['#75cafa','#c4efff','#fff8de']);
    spellOrb(p,23,24,3,['#75cafa','#c4efff','#fff8de']);
  }else{
    spellOrb(p,Math.min(31,hx+3),Math.max(4,hy-6),m.skill==='Q'||m.charge?5:3,orb);
  }
  if (m.dash || m.skill==='R') { rect(2,7,5,1,'#a6f4ff'); rect(0,14,6,1,c.light); rect(2,24,5,1,'#a6f4ff'); }
}

function pistol(p: Pixels, start: Point, tip: Point, glow: string, firing: boolean) {
  const { segment, rect, poly } = p;
  const dx=tip[0]-start[0],dy=tip[1]-start[1],ln=Math.max(1,Math.hypot(dx,dy));
  const ux=dx/ln,uy=dy/ln;
  const head:Point=[tip[0]-ux,tip[1]-uy];
  segment(start,tip,5,ink); segment(start,head,3,'#9ba8ba');
  segment([start[0]+ux*2,start[1]+uy*2],head,1,'#edf4ff');
  segment(start,[start[0]-ux-uy*3,start[1]-uy+ux*3],3,'#2c3043');
  rect(head[0]-1,head[1]-1,2,2,glow);
  if (firing) {
    const [tx,ty]=tip;
    poly([[tx,ty],[tx+ux*2-uy*2,ty+uy*2+ux*2],[tx+ux*5,ty+uy*5],
      [tx+ux*2+uy*2,ty+uy*2-ux*2]],'#ffe0a0');
    rect(tx+ux,ty+uy,2,2,'#fffbea');
  }
}

function lucian(p: Pixels, c: ThemeColorDef, m: Motion, empowered=false) {
  const { rect, poly, segment } = p;
  const x=m.lean,y=m.y;
  const coat = '#d5dce4', shaded = '#7e8ca1', pants = '#263a4d', deepSkin = '#80503f', lightSkin = '#ba8164';
  const wing = m.dash?-5:m.walk?-Math.abs(m.step):0;
  // Long pale double coat split and flowing scarf, dark fitted combat armor.
  poly([[10+x,12+y],[22+x,12+y],[23+x,23+y],[21+x,30],[16+x,26],[10+wing,33],[5+wing,31],[8+x,20+y]],ink);
  poly([[11+x,14+y],[16+x,15+y],[15+x,25],[9+wing,31],[7+wing,30],[10+x,20+y]],coat);
  poly([[18+x,15+y],[22+x,14+y],[21+x,24],[20+x,28],[17+x,26]],shaded);
  rect(10+x,18+y,2,6,c.hex); rect(9+wing,27,2,3,c.dark);
  facingLegs(p,c,m);
  poly([[13+x,13+y],[22+x,12+y],[25+x,17+y],[22+x,24+y],[13+x,24+y],[11+x,18+y]],ink);
  poly([[14+x,14+y],[21+x,14+y],[23+x,18+y],[21+x,22+y],[14+x,22+y],[13+x,18+y]],pants);
  poly([[13+x,13+y],[17+x,14+y],[19+x,19+y],[16+x,21+y],[12+x,18+y]],coat);
  rect(16+x,15+y,5,2,c.hex); rect(17+x,16+y,2,2,c.light);
  rect(14+x,22+y,8,2,'#a59069');
  // Dark-skinned angular face, swept braids, silver shoulder plates.
  poly([[12+x,5+y],[17+x,1+y],[23+x,3+y],[25+x,7+y],[24+x,12+y],[20+x,14+y],[13+x,12+y]],ink);
  poly([[14+x,5+y],[17+x,3+y],[22+x,4+y],[24+x,7+y],[23+x,11+y],[20+x,12+y],[14+x,10+y]],deepSkin);
  rect(18+x,7+y,5,4,lightSkin); rect(21+x,8+y,2,1,'#e2cfc7'); rect(20+x,11+y,3,1,deepSkin);
  poly([[12+x,4+y],[16+x,1+y],[21+x,2+y],[23+x,4+y],[17+x,5+y],[16+x,8+y],[12+x,8+y]],'#292633');
  rect(13+x,3+y,2,5,'#443949'); rect(11+x,6+y,2,3,'#292633');
  rect(12+x,13+y,6,3,shaded); rect(12+x,13+y,5,1,coat); rect(20+x,13+y,5,2,coat);
  const double = m.skill==='R';
  const shooting = m.attack||m.skill==='Q'||m.skill==='W'||double;
  const glow = m.skill==='W'?'#f7b65c':m.skill==='Q'?'#b2efff':c.light;
  let rear:Point=[9+(m.walk?m.step:0),20+y], rearTip:Point=[4+(m.walk?m.step:0),23+y];
  let hand:Point=[24,19+y], frontTip:Point=[30,22+y];
  if(m.wind){rear=[17,15+y];rearTip=[23,10+y];hand=[21,13+y];frontTip=[28,9+y];}
  if(shooting){rear=[21,20+y];rearTip=[30,19+y];hand=[27,14+y];frontTip=[33,14+y];}
  if(double){rear=[23,21+y];rearTip=[33,21+y];hand=[26,12+y];frontTip=[33,12+y];}
  if(m.dash||m.skill==='E'){rear=[10,16+y];rearTip=[4,14+y];hand=[27,17+y];frontTip=[33,19+y];}
  if(m.recover){rear=[17,21+y];rearTip=[23,26+y];hand=[23,19+y];frontTip=[30,25+y];}
  segment([13+x,15+y],rear,5,ink); segment([13+x,15+y],rear,3,pants);
  pistol(p,rear,rearTip,c.light,double||m.attack);
  segment([23+x,15+y],hand,5,ink); segment([23+x,15+y],hand,3,coat);
  rect(hand[0]-1,hand[1]-1,3,3,deepSkin);
  pistol(p,hand,frontTip,glow,shooting);
  if(empowered){
    for(const [gx,gy] of [rear,hand]){
      rect(gx-3,gy-1,7,3,'#ffbc56');rect(gx-1,gy-3,3,7,'#ffbc56');
      rect(gx-2,gy-2,5,5,'#ffe095');rect(gx-1,gy-1,3,3,'#fffbea');
      rect(gx-4,gy-3,1,1,'#fff4cd');rect(gx+4,gy+3,1,1,'#fff4cd');
    }
  }
  if(m.skill==='W'){rect(30,8,3,1,paleGold);rect(31,7,1,3,paleGold);}
  if(m.dash||m.skill==='E'){rect(1,10,5,1,c.light);rect(2,25,5,1,coat);rect(0,17,4,1,c.hex);}
}

/** Extra server-driven poses share the existing motion vocabulary. */
export function drawExpandedHeroArt(id:string,color:ThemeColorDef,pose:HeroPose,flip:boolean,scale:number,empowered=false):HTMLCanvasElement{
  const {canvas,pixels}=pixelCanvas();
  const name=String(pose);
  const demon=id==='swain'&&name.startsWith('demon');
  const spin=id==='garen'&&name.startsWith('spin')?Math.max(0,Number(name.slice(4))||0):0;
  const ordinary=demon?name.slice(5,6).toLowerCase()+name.slice(6):spin?'castE':name;
  const state=motion(ordinary as HeroPose);
  switch(id){
    case 'garen': garen(pixels,color,state,spin);break;
    case 'leesin': leeSin(pixels,color,state);break;
    case 'swain': swain(pixels,color,state,demon,ordinary==='breathe'||ordinary==='walk2'||ordinary==='walk4'||ordinary==='attack'||ordinary==='castR');break;
    case 'ahri': ahri(pixels,color,state);break;
    case 'lucian': lucian(pixels,color,state,empowered);break;
    default: throw new Error('Unsupported expanded hero artwork: '+id);
  }
  return upscale(canvas,flip,scale);
}
