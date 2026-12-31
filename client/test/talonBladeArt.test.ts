import test from 'node:test';
import assert from 'node:assert/strict';
import type Phaser from 'phaser';
import type {SnapshotProjectile,SnapshotZone} from '../src/protocol';
import {TalonBladeLayer} from '../src/fx/talonBladeLayer';
import {loadTalonBladeArt,TALON_BLADE_FRAMES,TALON_BLADE_KEY,talonBladePose,talonParkedBladePose,talonBladeSpinAngle} from '../src/talonEffects';

const moving:SnapshotProjectile={id:'w',visual:'talon_w_out',kind:'hero_skillshot',team:'blue',ownerColor:'#8ac',
  x:220,y:120,vx:720,vy:0,radius:16,visualHeight:40};
const parked:SnapshotZone={id:'z',visual:'talon_r_blade',team:'blue',color:'#8ac',
  x:220,y:160,radius:16,remaining:.25,duration:.25,angle:0,visualHeight:40};
test('W/R share exactly the same spin, size and texture cells through all phases',()=>{
  const clock=.1,w=talonBladePose(moving,clock)!;
  assert.deepEqual(w,{frame:'w-out',x:220,y:120,size:40,angle:talonBladeSpinAngle(clock)});
  assert.equal(w.angle,Math.PI/2);
  assert.equal(talonParkedBladePose({...parked,visual:'talon_w_blade'}),undefined,'W never parks');
  const returning=talonBladePose({...moving,id:'return',visual:'talon_w_return',vx:-980},clock)!;
  assert.equal(returning.frame,'w-return');assert.equal(returning.angle,w.angle,'return preserves exact spin phase');
  assert.equal(returning.x,w.x);assert.equal(returning.y,w.y);
  assert.ok(Math.abs(talonBladeSpinAngle(.1+.4)-w.angle)<1e-12,'one complete revolution in .4s');
  assert.ok(Math.abs(talonBladeSpinAngle(.116)-w.angle-Math.PI*.08)<1e-12);
  const r=talonBladePose({...moving,visual:'talon_r_out',vx:0,vy:-950},clock)!;
  assert.equal(r.frame,'r-out');assert.equal(r.size,w.size);assert.equal(r.angle,w.angle);
  assert.deepEqual(TALON_BLADE_FRAMES['r-out'],TALON_BLADE_FRAMES['w-out']);
  assert.deepEqual(TALON_BLADE_FRAMES['r-return'],TALON_BLADE_FRAMES['w-return']);
  assert.deepEqual(talonParkedBladePose({...parked,angle:-Math.PI/2},clock),r);
  assert.equal(talonBladePose({...moving,visual:'talon_r_return',vx:0,vy:0},clock)?.angle,w.angle);
  assert.equal(talonBladePose({...moving,visual:'lux_q'}),undefined);
  assert.deepEqual(talonParkedBladePose({...parked,angle:undefined},clock),r,'art spin does not depend on parked heading');
  assert.equal(talonBladePose({...moving,x:NaN}),undefined);
});
test('native authored blade pool culls, reuses and clears moving and parked knives; overflow remains fallback',async()=>{
  const orig=globalThis.Image;
  class Stub{
    naturalWidth=512;naturalHeight=256;onload:(()=>void)|null=null;onerror:(()=>void)|null=null;
    set src(_v:string){queueMicrotask(()=>this.onload?.());}
  }
  globalThis.Image=Stub as unknown as typeof Image;
  try{assert.equal(await loadTalonBladeArt(),true);}finally{globalThis.Image=orig;}
  let exists=false,created=0,destroyed=0;
  const frames=new Set<string>();
  const texture={has:(key:string)=>frames.has(key),add:(key:string)=>frames.add(key)};
  const nodes:Array<{visible:boolean;depth:number;x:number;y:number;frame:{name:string};rotation:number;size:number}>=[];
  const scene={
    textures:{exists:()=>exists,get:()=>texture,addImage:(key:string)=>{assert.equal(key,TALON_BLADE_KEY);exists=true;return texture;},remove:()=>{exists=false;}},
    add:{image:()=>{
      created++;
      const node={visible:true,depth:0,x:0,y:0,frame:{name:''},rotation:0,size:0,
        setDepth:(n:number)=>{node.depth=n;return node;},setTexture:(_key:string,frame:string)=>{node.frame.name=frame;return node;},
        setOrigin:()=>node,setPosition:(x:number,y:number)=>{node.x=x;node.y=y;return node;},
        setRotation:(a:number)=>{node.rotation=a;return node;},setDisplaySize:(s:number)=>{node.size=s;return node;},
        setAlpha:()=>node,setVisible:(v:boolean)=>{node.visible=v;return node;},destroy:()=>{destroyed++;}};
      nodes.push(node);return node;
    }},
  } as unknown as Phaser.Scene;
  const layer=new TalonBladeLayer(scene),bounds={left:0,top:0,right:500,bottom:500};
  assert.equal(frames.size,Object.keys(TALON_BLADE_FRAMES).length);
  layer.update(.016,bounds,[moving],[]);assert.equal(layer.hasProjectile('w'),true);
  assert.equal(nodes[0].rotation,talonBladeSpinAngle(layer.spinClock));
  layer.update(.016,bounds,[{...moving,id:'back',visual:'talon_w_return',x:200,vx:-980}],[]);
  assert.equal(created,1);assert.equal(layer.hasProjectile('w'),false);assert.equal(nodes[0].frame.name,'w-return');
  assert.equal(nodes[0].rotation,talonBladeSpinAngle(layer.spinClock));
  layer.update(.016,bounds,[],[parked]);assert.equal(layer.hasProjectile('back'),false);assert.equal(layer.hasZone('z'),true);
  assert.equal(created,1);assert.equal(nodes[0].y,120);assert.equal(nodes[0].frame.name,'r-out');
  const heldAngle=nodes[0].rotation;
  layer.update(.016,bounds,[],[parked]);
  assert.equal(nodes[0].y,120);assert.notEqual(nodes[0].rotation,heldAngle,'parked R spins in place');
  assert.equal(nodes[0].rotation,talonBladeSpinAngle(layer.spinClock));assert.equal(nodes[0].size,40);
  layer.update(.016,bounds,[{...moving,visual:'talon_r_return',x:200,vx:-1150}],[]);
  assert.equal(layer.hasZone('z'),false);assert.equal(nodes[0].frame.name,'r-return');
  assert.equal(nodes[0].rotation,talonBladeSpinAngle(layer.spinClock));assert.equal(nodes[0].size,40);
  const many=Array.from({length:200},(_,i)=>({...moving,id:'blade'+i}));
  layer.update(.016,bounds,many,[]);assert.equal(layer.count,192);assert.equal(layer.hasProjectile('blade199'),false);
  assert.equal(created,192);assert.ok(nodes.every(n=>n.depth<10001&&n.visible));
  layer.update(.016,bounds,[{...moving,x:5000}],[]);assert.equal(layer.count,0);
  layer.destroy();assert.equal(destroyed,192);assert.equal(exists,false);
});

import {talonComboPose} from '../src/talonCastEffects';
test('Q recovery stays visible and the second AA pose waits for its actual hit tick',()=>{
  const art={preQTick:35,normalTick:42,qTick:35,recoveryUntilTick:38};
  assert.equal(talonComboPose(art,false,34.9),undefined);
  assert.equal(talonComboPose(art,false,35.1),'attack');
  assert.equal(talonComboPose(art,false,36.6),'castQ');
  assert.equal(talonComboPose(art,false,37.9),'castQ');
  assert.equal(talonComboPose(art,false,38.1),'windup');
  assert.equal(talonComboPose(art,false,41.9),'windup');
  assert.equal(talonComboPose(art,false,42.1),'attack');
});

test('Q without reset does not paint a second attack while natural cooldown is waiting',()=>{
  const art={preQTick:35,normalTick:35,qTick:35,recoveryUntilTick:38};
  assert.equal(talonComboPose(art,false,37.9,'attack'),'castQ');
  assert.equal(talonComboPose(art,false,38.1,'attack'),'recover');
  assert.equal(talonComboPose(art,false,38.1,'windup'),undefined);
});
