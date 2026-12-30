import test from 'node:test';
import assert from 'node:assert/strict';
import {PixelEffectLayer,loadPixelEffectArt,PIXEL_EFFECT_DEPTH} from '../src/fx/pixelEffectLayer';
import atlas from '../src/fx/pixelEffectAtlas.json';
import type {VfxEvent,SnapshotProjectile} from '../src/protocol';
import type Phaser from 'phaser';

test('native atlas pool is bounded, reused, follows authority and clears',async()=>{
  const orig=globalThis.Image;
  let shouldFail=true;
  class ImageStub{
    naturalWidth=atlas.width;naturalHeight=atlas.height;onload:(()=>void)|null=null;onerror:(()=>void)|null=null;
    set src(_value:string){queueMicrotask(()=>shouldFail?this.onerror?.():this.onload?.());}
  }
  globalThis.Image=ImageStub as unknown as typeof Image;
  try{assert.equal(await loadPixelEffectArt(),false);shouldFail=false;assert.equal(await loadPixelEffectArt(),true);}finally{globalThis.Image=orig;}
  let created=0,destroyed=0,texture=false;
  type Node={visible:boolean;x:number;y:number;depth:number};
  const nodes:Node[]=[];
  const scene={
    textures:{exists:()=>texture,addAtlas:()=>{texture=true;},remove:()=>{texture=false;}},
    add:{image:()=>{
      created++;
      const node={visible:true,x:0,y:0,depth:0,setDepth:(v:number)=>{node.depth=v;return node;},setTexture:()=>node,setOrigin:()=>node,setRotation:()=>node,setScale:()=>node,setAlpha:()=>node,
        setPosition:(x:number,y:number)=>{node.x=x;node.y=y;return node;},setVisible:(v:boolean)=>{node.visible=v;return node;},destroy:()=>{destroyed++;}};
      nodes.push(node);return node;
    }},
  } as unknown as Phaser.Scene;
  const layer=new PixelEffectLayer(scene),bounds={left:0,top:0,right:500,bottom:500};
  const e:VfxEvent={id:1,kind:'hero_area',visual:'annie_r',x:100,y:100,radius:50};
  layer.setQuality('low');
  for(let i=0;i<60;i++)layer.emit({...e,id:i,x:20+i*3},bounds);
  assert.equal(layer.count,16);assert.equal(created,16);
  assert.equal(layer.hasEvent(0),true);assert.equal(layer.hasEvent(59),false,'budget fallback retains old effect');
  assert.ok(nodes.every(n=>n.depth===PIXEL_EFFECT_DEPTH.foreground&&n.depth<10001));
  layer.reset();
  for(let i=0;i<15;i++)layer.emit({...e,id:i,x:20+i*3},bounds);
  assert.equal(layer.emit({id:99,kind:'malphite_r_impact',x:100,y:100,radius:50},bounds),false);
  assert.equal(layer.count,15,'multi-cue replacement must not partially consume budget');
  assert.equal(layer.hasEvent(99),false,'legacy impact remains when any cue cannot fit');
  layer.reset();
  layer.emit({id:100,kind:'malphite_e',x:100,y:100,radius:50},bounds);
  assert.ok(nodes.filter(n=>n.visible).every(n=>n.depth===PIXEL_EFFECT_DEPTH.ground&&n.depth<0));
  const groundCount=layer.count;layer.update(NaN,bounds,[],[]);assert.equal(layer.count,groundCount);
  layer.update(200,bounds,[],[]);assert.equal(layer.count,groundCount,'dt clamp prevents instant burst expiry');
  layer.reset();assert.equal(layer.count,0);assert.ok(nodes.every(n=>!n.visible));assert.equal(layer.hasEvent(0),false);
  const p:SnapshotProjectile={id:'p',kind:'hero_skillshot',visual:'morgana_q',team:'blue',ownerColor:'#d0f',x:120,y:80,vx:20,vy:0,radius:15};
  layer.update(.016,bounds,[p],[]);assert.ok(layer.hasProjectile(p.id));
  layer.update(.016,bounds,[{...p,x:150,y:120}],[]);
  assert.equal(created,16);assert.ok(nodes.some(n=>n.visible&&n.x===150&&n.y===120));
  layer.update(.016,bounds,[],[]);assert.equal(layer.count,0);assert.equal(layer.hasProjectile(p.id),false);
  layer.destroy();assert.equal(destroyed,16);assert.equal(texture,false);
});
