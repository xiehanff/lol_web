import type Phaser from 'phaser';
import type {FxPreset} from './fxPresets';

// Pre-coloured transparent pixel sprites: Canvas mode does not support the
// WebGL tint pipeline. Art exports may replace a texture without touching the
// emitter or server contract. Pixel grid is 12 × 12.
const palettes:Record<FxPreset,readonly [string,string,string]> = {
  frost:['#316887','#8ce5fa','#efffff'],
  frostDust:['#40778e','#a0d8e7','#e9fdff'],
  shadow:['#4c225f','#a357d0','#dfb3ff'],
  shadowSpark:['#4c236a','#b568df','#efd2ff'],
  solar:['#cc8c36','#ffe58a','#fffce8'],
  solarDust:['#d9a84c','#ffedac','#ffffe9'],
  hexSpark:['#27617b','#75e9ef','#f2ffff'],
  jinxSpark:['#88396c','#f18fd2','#fff0f8'],
  jinxEmber:['#b75b55','#f5ae69','#fff5d4'],
  stoneChip:['#332a26','#a58c70','#ffd782'],
  leafChip:['#395b3a','#98cd6c','#e2ffb5'],
  hexDebris:['#613746','#e69a72','#ffebc8'],
};
export function createFxTexture(scene:Phaser.Scene,preset:FxPreset):string{
  const key='fx-pixel-'+preset;
  if(scene.textures.exists(key))return key;
  const t=scene.textures.createCanvas(key,12,12)!;
  const ctx=t.context,[shadow,mid,light]=palettes[preset];
  ctx.imageSmoothingEnabled=false;
  const r=(x:number,y:number,w:number,h:number,c:string)=>{ctx.fillStyle=c;ctx.fillRect(x,y,w,h);};
  if(preset==='frost'){
    // Broken ice shard with a tapered stepped silhouette.
    r(6,0,2,2,mid);r(4,2,5,2,shadow);r(3,4,5,3,mid);r(2,7,4,2,shadow);r(2,9,2,2,shadow);
    r(5,2,2,3,light);r(4,5,2,3,light);r(3,8,1,1,mid);
  }else if(preset==='shadow'){
    r(4,1,4,2,shadow);r(2,3,8,5,shadow);r(4,8,4,2,shadow);
    r(4,3,4,4,mid);r(5,4,2,2,light);r(2,7,3,2,mid);
  }else if(preset==='hexSpark'){
    // Angular electric bolt, readable at low resolution.
    r(6,1,4,2,shadow);r(4,3,5,2,mid);r(2,5,8,2,shadow);r(5,5,4,2,light);r(4,7,4,2,mid);r(3,9,3,2,shadow);
    r(6,3,2,2,light);r(3,9,2,1,light);
  }else if(preset==='leafChip'){r(4,1,4,2,shadow);r(2,3,8,3,shadow);r(3,4,6,3,mid);r(5,5,4,2,light);r(1,8,4,2,shadow);
  }else if(preset==='hexDebris'||preset==='stoneChip'){
    // Heavy copper chip with distinct facets, not a generic star.
    r(3,2,6,2,shadow);r(2,4,8,4,shadow);r(3,8,6,2,shadow);
    r(3,3,5,4,mid);r(4,4,3,2,light);r(4,8,4,1,mid);
  }else{
    // Sparse glints, distinct from the actual damaging body/beam.
    r(5,1,2,10,shadow);r(1,5,10,2,shadow);r(4,3,4,6,mid);r(3,4,6,4,mid);
    r(5,3,2,6,light);r(3,5,6,2,light);r(5,5,2,2,'#ffffff');
  }
  t.refresh();
  return key;
}
