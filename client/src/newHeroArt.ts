import type { HeroPose } from './heroArt';
import type { ThemeColorDef } from './protocol';

type Point = [number, number];
const outline = '#111927';
const white = '#f2f7f9';
const skin = '#f0c49e';
const skinShadow = '#bb7f63';
const metal = '#8f9eb2';
const darkMetal = '#43516a';
const gold = '#d9ac54';
const brightGold = '#ffe5a0';

interface Pixels {
  rect(x: number, y: number, w: number, h: number, fill: string): void;
  poly(points: Point[], fill: string): void;
  segment(a: Point, b: Point, width: number, fill: string): void;
}

function pixelCanvas(): { canvas: HTMLCanvasElement; pixels: Pixels } {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 36;
  const ctx = canvas.getContext('2d')!;
  const rect: Pixels['rect'] = (x, y, w, h, fill) => {
    if (w <= 0 || h <= 0) return;
    ctx.fillStyle = fill;
    ctx.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h));
  };
  const poly: Pixels['poly'] = (points, fill) => {
    const low = Math.floor(Math.min(...points.map(p => p[1])));
    const high = Math.ceil(Math.max(...points.map(p => p[1])));
    for (let y = low; y < high; y++) {
      const cuts: number[] = [];
      for (let i = 0; i < points.length; i++) {
        const a = points[i], b = points[(i + 1) % points.length];
        if ((a[1] <= y + .5 && b[1] > y + .5) || (b[1] <= y + .5 && a[1] > y + .5)) {
          cuts.push(a[0] + (y + .5 - a[1]) * (b[0] - a[0]) / (b[1] - a[1]));
        }
      }
      cuts.sort((a, b) => a - b);
      for (let i = 0; i + 1 < cuts.length; i += 2) {
        const x = Math.round(cuts[i]), w = Math.round(cuts[i + 1]) - x;
        rect(x, y, w, 1, fill);
      }
    }
  };
  const segment: Pixels['segment'] = ([x0, y0], [x1, y1], width, fill) => {
    const count = Math.ceil(Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0), 1));
    for (let i = 0; i <= count; i++) {
      const t = i / count;
      rect(x0 + (x1 - x0) * t - Math.floor(width / 2),
        y0 + (y1 - y0) * t - Math.floor(width / 2), width, width, fill);
    }
  };
  return { canvas, pixels: { rect, poly, segment } };
}

function upscale(canvas: HTMLCanvasElement, flip: boolean, scale: number): HTMLCanvasElement {
  const out = document.createElement('canvas');
  out.width = out.height = Math.round(36 * scale);
  const ctx = out.getContext('2d')!;
  ctx.imageSmoothingEnabled = false;
  if (flip) { ctx.translate(out.width, 0); ctx.scale(-1, 1); }
  ctx.drawImage(canvas, 0, 0, out.width, out.height);
  return out;
}

function motion(pose: HeroPose) {
  const walk = pose.startsWith('walk');
  const step = pose === 'walk1' ? -3 : pose === 'walk2' ? -1 : pose === 'walk3' ? 3 : pose === 'walk4' ? 1 : 0;
  const rearLift = pose === 'walk2' ? 2 : pose === 'walk3' ? 1 : 0;
  const frontLift = pose === 'walk4' ? 2 : pose === 'walk1' ? 1 : 0;
  const dash = pose === 'dashQ' || pose === 'dashR' || pose === 'roll1' || pose === 'roll2';
  const wind = pose === 'windup';
  const attack = pose === 'attack';
  const recover = pose === 'recover';
  const charge = pose === 'charge';
  const stagger = pose === 'stagger';
  const skill = pose === 'castWThrust' ? 'WThrust' : pose.startsWith('cast') ? pose.slice(-1) : '';
  const bob = pose === 'breathe' || pose === 'walk2' || pose === 'walk4' ? 1 : 0;
  return { walk, step, rearLift, frontLift, dash, wind, attack, recover, charge, stagger, skill,
    y: bob + (wind || charge || stagger ? 2 : 0),
    lean: dash ? 3 : attack ? 2 : wind || stagger ? -1 : recover ? -1 : 0 };
}
type Motion = ReturnType<typeof motion>;

function facet(p: Pixels, outer: Point[], inner: Point[], shine: Point[], fill: string, hi: string) {
  p.poly(outer, outline);
  p.poly(inner, fill);
  p.poly(shine, hi);
}

function foot(p: Pixels, x: number, y: number, w: number, front: boolean, fill = darkMetal) {
  p.rect(x - 1, y - 1, w + 2, 4, outline);
  p.rect(x, y, w, 2, fill);
  if (front) p.rect(x + 1, y, w - 1, 1, metal);
}

function flame(p: Pixels, x: number, y: number, size: number, blue = false) {
  const a = blue ? '#70d9ff' : '#ff762d', b = blue ? '#c8f9ff' : '#ffda70';
  p.poly([[x, y + size], [x - size, y + 1], [x - 2, y - size + 1], [x, y - size],
    [x + 1, y - 2], [x + size - 1, y - size + 2], [x + size, y + 1], [x + 2, y + size]], outline);
  p.poly([[x - size + 1, y + 1], [x - 2, y - size + 2], [x, y - size + 1], [x + 1, y],
    [x + size - 2, y - size + 3], [x + size - 1, y + 1], [x + 1, y + size - 1]], a);
  p.poly([[x - 2, y + 1], [x, y - 2], [x + 2, y], [x + 1, y + size - 1], [x - 1, y + size - 1]], b);
}

function blitz(p: Pixels, c: ThemeColorDef, m: Motion) {
  const { rect, poly, segment } = p;
  const y = m.y, x = m.lean;
  const brass = '#ba893c', amber = '#e8ba57', brassDark = '#805824';
  const a = m.step, b = -m.step;
  // Short piston legs and heavy metal boots.
  poly([[10, 21 + y], [16, 21 + y], [15 + a, 30 - m.rearLift], [9 + a, 30 - m.rearLift]], outline);
  rect(11 + a, 25, 3, 4 - m.rearLift, metal); rect(10 + a, 24, 5, 2, brassDark);
  foot(p, 9 + a, 30 - m.rearLift, 7, false, brass);
  poly([[20, 21 + y], [26, 21 + y], [28 + b, 30 - m.frontLift], [20 + b, 30 - m.frontLift]], outline);
  rect(22 + b, 25, 3, 4 - m.frontLift, metal); rect(21 + b, 24, 5, 2, brassDark);
  foot(p, 20 + b, 30 - m.frontLift, 8, true, brass);
  // Broad cylindrical body and the iconic pressure gauge.
  facet(p, [[7 + x, 12 + y], [11 + x, 7 + y], [24 + x, 7 + y], [29 + x, 13 + y], [28 + x, 23 + y], [24 + x, 26 + y], [12 + x, 26 + y], [6 + x, 21 + y]],
    [[9 + x, 13 + y], [12 + x, 9 + y], [23 + x, 9 + y], [27 + x, 14 + y], [26 + x, 22 + y], [23 + x, 24 + y], [12 + x, 24 + y], [8 + x, 20 + y]],
    [[10 + x, 12 + y], [13 + x, 10 + y], [22 + x, 10 + y], [25 + x, 13 + y], [22 + x, 14 + y], [11 + x, 14 + y]], brass, amber);
  rect(12 + x, 19 + y, 11, 4, brassDark); rect(13 + x, 19 + y, 9, 2, c.hex);
  rect(16 + x, 14 + y, 7, 7, outline); rect(17 + x, 15 + y, 5, 5, darkMetal);
  rect(18 + x, 16 + y, 3, 3, c.light); rect(20 + x, 16 + y, 1, 1, white);
  // Helmet, yellow visor, bolts.
  rect(12 + x, 2 + y, 11, 8, outline); rect(11 + x, 5 + y, 13, 5, outline);
  rect(13 + x, 3 + y, 9, 6, brass); rect(14 + x, 3 + y, 7, 2, brightGold);
  rect(14 + x, 6 + y, 8, 2, '#3a352a'); rect(17 + x, 6 + y, 4, 1, c.light);
  rect(10 + x, 6 + y, 2, 2, metal); rect(22 + x, 5 + y, 2, 3, darkMetal);
  const fist = (fx: number, fy: number, open: boolean) => {
    rect(fx + 1, fy, 7, 10, outline); rect(fx, fy + 2, 9, 6, outline);
    rect(fx + 1, fy + 2, 7, 6, brass); rect(fx + 2, fy + 1, 5, 2, amber);
    rect(fx + 2, fy + 3, 2, 4, brassDark); rect(fx + 5, fy + 3, 2, 4, c.hex);
    if (open) {
      rect(fx + 7, fy, 2, 3, outline); rect(fx + 7, fy + 7, 2, 3, outline);
      rect(fx + 7, fy + 1, 1, 1, brightGold); rect(fx + 7, fy + 8, 1, 1, brightGold);
    }
  };
  const rear: Point = [3 + (m.walk ? m.step : 0), 15 + y - (m.skill === 'R' ? 5 : 0)];
  segment([11 + x, 14 + y], [rear[0] + 3, rear[1] + 3], 5, outline);
  segment([11 + x, 14 + y], [rear[0] + 3, rear[1] + 3], 3, metal);
  fist(rear[0], rear[1], false);
  const fx = m.skill === 'Q' ? 27 : m.skill === 'E' ? 26 : m.attack || m.dash ? 27 : m.wind ? 19 : m.recover ? 24 : 23;
  const fy = (m.skill === 'E' ? 4 : m.skill === 'R' ? 6 : m.attack || m.skill === 'Q' ? 12 : m.wind ? 10 : 15) + y;
  segment([25 + x, 13 + y], [fx + 2, fy + 5], 5, outline);
  segment([25 + x, 13 + y], [fx + 2, fy + 5], 3, darkMetal);
  fist(fx, fy, m.skill === 'Q');
  if (m.skill === 'Q') {
    for (let i = 0; i < 4; i++) rect(24 + 2 * i, 15 + y, 1, 2, brightGold);
  }
  if (m.skill === 'W' || m.dash) {
    rect(1, 22, 6, 2, c.light); rect(3, 26, 5, 1, brightGold); rect(0, 29, 5, 1, c.hex);
  }
  if (m.skill === 'R' || m.skill === 'E' || m.charge) {
    segment([5, 10], [9, 7], 1, '#c8faff'); segment([9, 7], [8, 3], 1, '#c8faff');
    segment([28, 8], [31, 5], 1, '#c8faff'); segment([31, 5], [34, 8], 1, c.light);
  }
}

function humanLegs(p: Pixels, c: ThemeColorDef, m: Motion, type: 'dress' | 'armor' | 'small') {
  const { poly, rect } = p;
  const x = m.lean, y = m.y;
  const left = m.step, right = -m.step;
  const h = type === 'small' ? 26 : 22;
  poly([[12 + x, h + y], [17 + x, h + y], [17 + left, 30 - m.rearLift], [10 + left, 30 - m.rearLift]], outline);
  poly([[19 + x, h + y], [24 + x, h + y], [25 + right, 30 - m.frontLift], [18 + right, 30 - m.frontLift]], outline);
  rect(12 + left, h + 2, 3, Math.max(1, 7 - m.rearLift - (type === 'small' ? 3 : 0)), type === 'small' ? skinShadow : c.dark);
  rect(20 + right, h + 2, 3, Math.max(1, 7 - m.frontLift - (type === 'small' ? 3 : 0)), type === 'small' ? skin : metal);
  foot(p, 10 + left, 31 - m.rearLift, 5, false, type === 'small' ? '#704258' : darkMetal);
  foot(p, 19 + right, 31 - m.frontLift, 6, true, type === 'small' ? '#704258' : darkMetal);
}

function lux(p: Pixels, c: ThemeColorDef, m: Motion) {
  const { rect, poly, segment } = p;
  const x = m.lean, y = m.y;
  // Long, loose gold hair, light robe and asymmetrical shoulder plates.
  poly([[12 + x, 3 + y], [21 + x, 1 + y], [25 + x, 8 + y], [21 + x, 14 + y], [12 + x, 17 + y], [8 + x - (m.dash ? 3 : 0), 23 + y], [9 + x, 8 + y]], outline);
  poly([[13 + x, 4 + y], [20 + x, 3 + y], [23 + x, 8 + y], [19 + x, 13 + y], [11 + x, 16 + y], [10 + x, 21 + y], [10 + x, 10 + y]], '#c89743');
  rect(11 + x, 6 + y, 3, 8, brightGold);
  humanLegs(p, c, m, 'dress');
  poly([[11 + x, 12 + y], [20 + x, 11 + y], [25 + x, 16 + y], [24 + x, 22 + y], [28 + x, 29], [16 + x, 27], [8 + x - (m.dash ? 4 : 0), 30], [12 + x, 20 + y]], outline);
  poly([[13 + x, 13 + y], [20 + x, 13 + y], [23 + x, 17 + y], [22 + x, 23 + y], [25 + x, 27], [17 + x, 25], [11 + x - (m.dash ? 3 : 0), 27], [14 + x, 20 + y]], '#e0e5e8');
  poly([[15 + x, 14 + y], [20 + x, 15 + y], [20 + x, 20 + y], [18 + x, 25], [13 + x, 26], [15 + x, 20 + y]], c.hex);
  rect(15 + x, 14 + y, 3, 2, c.light); rect(14 + x, 21 + y, 8, 2, gold); rect(17 + x, 21 + y, 2, 2, brightGold);
  rect(10 + x, 14 + y, 5, 4, outline); rect(11 + x, 14 + y, 4, 2, metal);
  rect(16 + x, 6 + y, 8, 6, outline); rect(16 + x, 6 + y, 7, 5, skin);
  poly([[12 + x, 3 + y], [20 + x, 2 + y], [24 + x, 6 + y], [17 + x, 5 + y], [15 + x, 10 + y], [12 + x, 8 + y]], '#f4ce66');
  rect(15 + x, 4 + y, 4, 2, brightGold); rect(21 + x, 8 + y, 2, 1, '#4478a3'); rect(20 + x, 11 + y, 3, 1, skinShadow);
  const horizontal = m.attack || m.skill === 'Q' || m.skill === 'R' || m.dash;
  const hand: Point = [horizontal ? 25 : m.wind ? 20 : 23, (m.skill === 'W' ? 9 : m.skill === 'E' ? 14 : horizontal ? 16 : 19) + y];
  segment([18 + x, 15 + y], hand, 4, outline); segment([18 + x, 15 + y], hand, 2, '#e2e5e9');
  rect(hand[0] - 1, hand[1] - 1, 3, 3, skin);
  // Staff changes direction with attack/beam; the gold diamond remains readable.
  const crystal: Point = horizontal ? [32, hand[1] - 1] : [29, m.skill === 'W' ? 3 : 9 + y];
  const base: Point = horizontal ? [11 + x, hand[1] + 2] : [24, 31];
  segment(base, crystal, 4, outline); segment(base, crystal, 2, gold);
  const [cx, cy] = crystal, r = m.skill === 'R' || m.charge ? 5 : 4;
  poly([[cx, cy - r], [cx + r, cy], [cx, cy + r], [cx - r, cy]], outline);
  poly([[cx, cy - r + 1], [cx + r - 1, cy], [cx, cy + r - 1], [cx - r + 1, cy]], c.light);
  rect(cx - 1, cy - 1, 2, 2, white);
  if (m.skill === 'E') flame(p, 32, 10, 3, true);
  if (m.skill === 'W') rect(27, 3, 3, 1, white);
}

function ashe(p: Pixels, c: ThemeColorDef, m: Motion) {
  const { rect, poly, segment } = p;
  const x = m.lean, y = m.y;
  const ice = '#a5efff';
  // Angular winter hood and a forked cloak that streams as she walks.
  const cape = m.dash ? -5 : m.walk ? -2 - Math.abs(m.step) : 0;
  poly([[13 + x, 10 + y], [10 + x, 12 + y], [5 + cape, 24], [3 + cape, 32], [11 + cape, 28], [15 + x, 32], [21 + x, 19 + y]], outline);
  poly([[13 + x, 12 + y], [10 + x, 15 + y], [6 + cape, 25], [5 + cape, 29], [11 + cape, 26], [15 + x, 29], [19 + x, 19 + y]], '#315872');
  poly([[10 + x, 16 + y], [7 + cape, 25], [6 + cape, 28], [11 + cape, 24], [14 + x, 18 + y]], c.hex);
  humanLegs(p, c, m, 'armor');
  poly([[11 + x, 12 + y], [21 + x, 11 + y], [25 + x, 15 + y], [22 + x, 24 + y], [13 + x, 24 + y], [9 + x, 18 + y]], outline);
  poly([[13 + x, 13 + y], [20 + x, 12 + y], [23 + x, 16 + y], [21 + x, 22 + y], [14 + x, 22 + y], [11 + x, 18 + y]], '#253c54');
  rect(13 + x, 14 + y, 7, 2, c.hex); rect(15 + x, 16 + y, 4, 4, c.dark); rect(15 + x, 21 + y, 7, 2, metal);
  poly([[10 + x, 7 + y], [12 + x, 3 + y], [18 + x, 0 + y], [24 + x, 5 + y], [25 + x, 11 + y], [20 + x, 14 + y], [12 + x, 12 + y]], outline);
  poly([[12 + x, 7 + y], [13 + x, 4 + y], [18 + x, 2 + y], [22 + x, 6 + y], [23 + x, 10 + y], [19 + x, 12 + y], [13 + x, 11 + y]], '#436d86');
  rect(16 + x, 7 + y, 7, 4, skin); rect(16 + x, 8 + y, 3, 5, '#e8e7ed'); rect(21 + x, 8 + y, 2, 1, '#3d7eb8');
  rect(13 + x, 5 + y, 2, 4, ice); rect(17 + x, 3 + y, 2, 2, c.light);
  const bx = m.wind ? 24 : m.attack || m.skill ? 27 : m.recover ? 25 : 24;
  const by = (m.skill === 'E' ? 11 : m.skill === 'R' ? 13 : 16) + y;
  const wide = m.skill === 'W' || m.skill === 'R' || m.charge;
  const bowTop: Point = [bx - 4, by - (wide ? 14 : 11)], bowBottom: Point = [bx - 4, by + (wide ? 14 : 11)];
  const bowCenter: Point = [bx + 3, by];
  segment([18 + x, 15 + y], [bx, by], 4, outline); segment([18 + x, 15 + y], [bx, by], 2, metal);
  const backHand: Point = [m.wind || m.skill === 'R' ? 14 + x : 20 + x, by];
  segment([13 + x, 16 + y], backHand, 3, outline); rect(backHand[0], backHand[1] - 1, 2, 3, skin);
  // Crystalline recurve bow and an actual stretched string.
  segment(bowTop, [bx + 2, by - 7], 4, outline); segment([bx + 2, by - 7], bowCenter, 4, outline);
  segment(bowCenter, [bx + 2, by + 7], 4, outline); segment([bx + 2, by + 7], bowBottom, 4, outline);
  segment(bowTop, [bx + 2, by - 7], 2, ice); segment([bx + 2, by - 7], bowCenter, 2, '#72b4dc');
  segment(bowCenter, [bx + 2, by + 7], 2, '#72b4dc'); segment([bx + 2, by + 7], bowBottom, 2, ice);
  const stringHand: Point = [m.wind || m.skill ? backHand[0] : bx - 4, by];
  segment(bowTop, stringHand, 1, '#c9ebff'); segment(stringHand, bowBottom, 1, '#c9ebff');
  if (m.wind || m.attack || m.skill) {
    const shaftY = by;
    segment([stringHand[0], shaftY], [34, shaftY], wide ? 2 : 1, ice);
    poly([[31, shaftY - 2], [35, shaftY], [31, shaftY + 2]], '#e5fcff');
    if (m.skill === 'W') { segment([bx, by], [34, by - 5], 1, ice); segment([bx, by], [34, by + 5], 1, ice); }
  }
}

function teddy(p: Pixels, x: number, y: number, trim: string) {
  const { rect, poly } = p;
  rect(x, y, 3, 3, outline); rect(x + 5, y, 3, 3, outline);
  rect(x + 1, y + 1, 6, 6, outline); rect(x + 2, y + 2, 4, 4, '#b6784e');
  rect(x + 1, y + 5, 6, 6, outline); rect(x + 2, y + 6, 4, 4, '#975d41');
  rect(x - 1, y + 6, 3, 3, outline); rect(x + 6, y + 6, 3, 3, outline);
  rect(x + 3, y + 4, 2, 1, '#e6bc88'); rect(x + 3, y + 3, 1, 1, outline); rect(x + 5, y + 3, 1, 1, outline);
  poly([[x + 2, y + 6], [x + 6, y + 6], [x + 4, y + 8]], trim);
}

function annie(p: Pixels, c: ThemeColorDef, m: Motion) {
  const { rect, poly, segment } = p;
  const x = m.lean, y = m.y + 2;
  humanLegs(p, c, m, 'small');
  // Small silhouette, pink-red bob with a warm dress and bear-shaped backpack.
  rect(8 + x, 14 + y, 6, 11, outline); rect(9 + x, 15 + y, 4, 9, '#8f5e4d');
  rect(9 + x, 18 + y, 4, 3, '#c58a62');
  poly([[12 + x, 14 + y], [21 + x, 14 + y], [24 + x, 19 + y], [26 + x, 28], [9 + x, 28], [11 + x, 20 + y]], outline);
  poly([[13 + x, 16 + y], [20 + x, 16 + y], [22 + x, 21 + y], [24 + x, 26], [11 + x, 26], [13 + x, 21 + y]], c.hex);
  poly([[12 + x, 24], [15 + x, 20 + y], [17 + x, 27], [11 + x, 27]], c.dark);
  rect(13 + x, 16 + y, 8, 2, '#f0c9bd'); rect(16 + x, 18 + y, 5, 2, c.light);
  poly([[10 + x, 7 + y], [12 + x, 3 + y], [20 + x, 2 + y], [26 + x, 6 + y], [25 + x, 15 + y], [19 + x, 17 + y], [11 + x, 15 + y], [9 + x, 12 + y]], outline);
  poly([[11 + x, 7 + y], [13 + x, 4 + y], [20 + x, 3 + y], [24 + x, 7 + y], [24 + x, 14 + y], [18 + x, 15 + y], [12 + x, 14 + y], [10 + x, 12 + y]], '#b8424d');
  poly([[12 + x, 7 + y], [14 + x, 4 + y], [19 + x, 4 + y], [23 + x, 6 + y], [18 + x, 8 + y], [13 + x, 10 + y]], '#f4776d');
  rect(16 + x, 9 + y, 8, 5, skin); rect(16 + x, 9 + y, 2, 5, skinShadow);
  rect(21 + x, 10 + y, 2, 1, '#3b4154'); rect(21 + x, 13 + y, 2, 1, '#c87f70');
  rect(12 + x, 4 + y, 3, 2, c.light); rect(23 + x, 5 + y, 2, 2, c.light);
  const bearX = m.skill === 'R' ? 5 : 5 + (m.walk ? Math.round(m.step / 2) : 0), bearY = m.skill === 'R' ? 10 : 18 + y;
  teddy(p, bearX, bearY, c.light);
  const fx = m.wind ? 22 : m.attack || m.skill === 'Q' || m.skill === 'W' ? 28 : 25;
  const fy = (m.skill === 'R' ? 11 : m.skill === 'E' ? 15 : m.attack || m.skill === 'Q' || m.skill === 'W' ? 15 : 19) + y;
  segment([20 + x, 17 + y], [fx, fy], 4, outline);
  segment([20 + x, 17 + y], [fx, fy], 2, skin);
  if (m.wind || m.attack || m.skill || m.charge) {
    const size = m.skill === 'W' || m.skill === 'R' ? 5 : 3;
    flame(p, Math.min(30, fx + 2), Math.max(5, fy - 4), size);
  }
  if (m.skill === 'E') {
    rect(27, 8, 4, 1, '#ffda70'); rect(31, 9, 1, 6, '#ff9c55'); rect(28, 16, 3, 1, '#ffda70');
  }
}

/** A longer spear with a separate faceted head and a visible metal butt cap. */
function xinSpear(p: Pixels, end: Point, tip: Point, bronze: string) {
  const { segment, poly } = p;
  const vx = tip[0] - end[0], vy = tip[1] - end[1], len = Math.hypot(vx, vy);
  const ux = vx / len, uy = vy / len;
  const at = (back: number, side = 0): Point => [tip[0] - ux * back - uy * side, tip[1] - uy * back + ux * side];
  segment(end, at(7), 4, outline);
  segment(end, at(7), 2, bronze);
  segment(end, [end[0] + ux * 2, end[1] + uy * 2], 2, metal);
  segment(at(10), at(7), 3, gold);
  poly([tip, at(6, 3), at(9, 1), at(9, -1), at(6, -3)], outline);
  poly([at(1), at(6, 2), at(8), at(6, -2)], metal);
  poly([at(1), at(7), at(6, -2)], white);
}

function xin(p: Pixels, c: ThemeColorDef, m: Motion) {
  const { rect, poly, segment } = p;
  const x = m.lean, y = m.y;
  const bronze = '#b19463';
  const thrust = m.attack || m.skill === 'Q' || m.skill === 'WThrust' || m.dash;
  const sweep = m.skill === 'R' || m.skill === 'W';
  const carry = !thrust && !sweep && !m.skill && !m.wind && !m.recover && !m.charge && !m.stagger;
  // The weapon follows the rear hand (not a strapped weapon). Draw it behind the body.
  const rearGrip: Point = [8, 19 + y];
  // High ponytail and sash fly in the opposite direction to thrust.
  const tail = m.dash ? -5 : m.walk ? -2 - Math.abs(m.step) / 2 : 0;
  poly([[16 + x, 3 + y], [11 + x, 2 + y], [8 + tail, 6], [6 + tail, 14], [8 + tail, 18], [11 + x, 10 + y]], outline);
  poly([[15 + x, 4 + y], [11 + x, 4 + y], [9 + tail, 8], [7 + tail, 14], [8 + tail, 15], [11 + x, 9 + y]], '#493834');
  if (carry) xinSpear(p, [15, 2 + y], [3, 32 + y], bronze);
  humanLegs(p, c, m, 'armor');
  poly([[10 + x, 12 + y], [22 + x, 11 + y], [27 + x, 16 + y], [22 + x, 23 + y], [25 + x, 27], [18 + x, 28], [10 + x, 26], [12 + x, 20 + y]], outline);
  poly([[12 + x, 13 + y], [21 + x, 13 + y], [24 + x, 16 + y], [21 + x, 22 + y], [23 + x, 25], [18 + x, 26], [12 + x, 25], [14 + x, 19 + y]], '#68778c');
  poly([[12 + x, 13 + y], [18 + x, 14 + y], [18 + x, 21 + y], [15 + x, 24], [11 + x, 22]], c.hex);
  rect(13 + x, 14 + y, 4, 1, c.light); rect(15 + x, 21 + y, 7, 2, gold); rect(18 + x, 22 + y, 2, 2, brightGold);
  poly([[13 + x, 4 + y], [18 + x, 2 + y], [23 + x, 5 + y], [24 + x, 11 + y], [20 + x, 15 + y], [14 + x, 13 + y]], outline);
  poly([[14 + x, 5 + y], [18 + x, 3 + y], [22 + x, 6 + y], [23 + x, 10 + y], [20 + x, 13 + y], [15 + x, 12 + y]], '#302b31');
  rect(16 + x, 7 + y, 7, 5, skin); rect(16 + x, 7 + y, 2, 4, skinShadow);
  rect(20 + x, 8 + y, 2, 1, outline); rect(20 + x, 11 + y, 2, 1, skinShadow); rect(14 + x, 4 + y, 4, 2, gold);
  if (carry) {
    // Rear arm reaches back to grip the shaft; the other fist guards the chest.
    segment([13 + x, 16 + y], [10, 21 + y], 5, outline);
    segment([13 + x, 16 + y], [10, 21 + y], 3, darkMetal);
    segment([10, 21 + y], rearGrip, 4, outline);
    segment([10, 21 + y], rearGrip, 2, metal);
    rect(rearGrip[0] - 2, rearGrip[1] - 2, 4, 4, outline);
    rect(rearGrip[0] - 1, rearGrip[1] - 1, 3, 2, skin);
  }
  const fx = carry ? 20 + x : thrust ? 26 : m.wind ? 19 : m.recover ? 22 : 24;
  const fy = (carry ? 14 : sweep ? 10 : m.skill === 'E' ? 12 : thrust ? 15 : m.recover ? 20 : 19) + y;
  facet(p, [[18 + x, 12 + y], [23 + x, 12 + y], [26 + x, 17 + y], [22 + x, 19 + y], [18 + x, 17 + y]],
    [[19 + x, 13 + y], [23 + x, 13 + y], [24 + x, 16 + y], [22 + x, 18 + y], [19 + x, 16 + y]],
    [[19 + x, 13 + y], [23 + x, 13 + y], [23 + x, 15 + y], [19 + x, 15 + y]], bronze, brightGold);
  segment([22 + x, 16 + y], [fx, fy], 5, outline); segment([22 + x, 16 + y], [fx, fy], 3, metal);
  rect(fx - 1, fy - 1, 3, 3, carry ? skin : darkMetal);
  if (carry) {
    rect(fx - 1, fy - 1, 2, 1, skinShadow);
  } else {
    const tip: Point = sweep ? [9, 3] : thrust ? [34, fy] : m.recover ? [32, 24 + y] : [30, 3 + y];
    const end: Point = sweep ? [33, 32] : thrust ? [2, fy + 2] : m.recover ? [4, 15 + y] : [16, 33];
    xinSpear(p, end, tip, bronze);
  }
  if (m.skill === 'WThrust' || m.skill === 'Q' || m.dash) rect(2, 16 + y, 5, 1, c.light);
  if (sweep) { segment([3, 11], [1, 18], 2, brightGold); segment([1, 18], [6, 28], 2, c.light); }
}

export function drawNewHeroArt(id: string, color: ThemeColorDef, pose: HeroPose, flip: boolean, scale: number): HTMLCanvasElement {
  const { canvas, pixels } = pixelCanvas();
  const state = motion(pose);
  switch (id) {
    case 'blitzcrank': blitz(pixels, color, state); break;
    case 'lux': lux(pixels, color, state); break;
    case 'ashe': ashe(pixels, color, state); break;
    case 'annie': annie(pixels, color, state); break;
    case 'xinzhao': xin(pixels, color, state); break;
    default: throw new Error('Unsupported hero artwork: ' + id);
  }
  return upscale(canvas, flip, scale);
}

/** A separate summoned unit, with its own walk, windup and claw-swing poses. */
export function drawTibbersArt(color: ThemeColorDef, pose: HeroPose, flip: boolean, scale: number): HTMLCanvasElement {
  const { canvas, pixels: p } = pixelCanvas();
  const m = motion(pose), { rect, poly, segment } = p;
  const x = m.lean, y = m.y;
  const fur = '#a46342', dark = '#683f35', hi = '#d49b62';
  poly([[8, 22 + y], [15, 22 + y], [15 + m.step, 32], [6 + m.step, 32]], outline);
  poly([[21, 22 + y], [28, 22 + y], [29 - m.step, 32], [20 - m.step, 32]], outline);
  rect(8 + m.step, 25, 5, 6 - m.rearLift, dark); rect(22 - m.step, 25, 5, 6 - m.frontLift, fur);
  foot(p, 6 + m.step, 31 - m.rearLift, 8, false, dark); foot(p, 20 - m.step, 31 - m.frontLift, 8, true, fur);
  facet(p, [[8 + x, 13 + y], [16 + x, 9 + y], [26 + x, 12 + y], [30 + x, 21 + y], [25 + x, 29], [10 + x, 29], [5 + x, 22 + y]],
    [[9 + x, 14 + y], [16 + x, 11 + y], [24 + x, 13 + y], [28 + x, 21 + y], [24 + x, 27], [11 + x, 27], [7 + x, 22 + y]],
    [[11 + x, 16 + y], [15 + x, 13 + y], [20 + x, 15 + y], [21 + x, 23 + y], [15 + x, 26], [11 + x, 23 + y]], fur, hi);
  rect(9 + x, 3 + y, 6, 6, outline); rect(10 + x, 4 + y, 4, 4, fur);
  rect(22 + x, 3 + y, 7, 6, outline); rect(23 + x, 4 + y, 4, 4, fur);
  poly([[12 + x, 3 + y], [23 + x, 3 + y], [28 + x, 8 + y], [26 + x, 15 + y], [20 + x, 17 + y], [12 + x, 15 + y], [9 + x, 9 + y]], outline);
  rect(12 + x, 5 + y, 14, 9, fur); rect(13 + x, 7 + y, 6, 3, hi); rect(19 + x, 10 + y, 7, 4, hi);
  rect(15 + x, 8 + y, 2, 2, '#ffb36a'); rect(22 + x, 8 + y, 2, 2, '#ffb36a');
  rect(22 + x, 11 + y, 3, 2, dark); rect(20 + x, 14 + y, 4, 1, outline);
  poly([[13 + x, 16 + y], [23 + x, 16 + y], [18 + x, 20 + y]], color.hex); rect(17 + x, 17 + y, 2, 2, color.light);
  const armX = m.attack || m.dash ? 29 : m.wind ? 23 : 26;
  const armY = (m.wind ? 9 : m.attack ? 14 : 20) + y;
  segment([23 + x, 16 + y], [armX, armY], 8, outline); segment([23 + x, 16 + y], [armX, armY], 6, fur);
  rect(armX - 2, armY - 2, 4, 2, hi);
  if (m.attack) { rect(34, armY - 2, 1, 2, brightGold); rect(34, armY + 1, 1, 2, brightGold); }
  return upscale(canvas, flip, scale);
}

export {pixelCanvas,upscale,motion,facet,foot,humanLegs};
export type {Point,Pixels,Motion};
