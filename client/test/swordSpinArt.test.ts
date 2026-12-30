import test from 'node:test';
import assert from 'node:assert/strict';
import {SPIN_FRAMES,spinAtlasFrame,swordSpin,drawSwordSpinTrail} from '../src/swordSpinArt.ts';
import type {SnapshotPlayer} from '../src/protocol.ts';

const garen={championId:'garen',alive:true,skills:{E:{active:true,geometry:{range:105}}},facing:0} as SnapshotPlayer;
const trynd={championId:'tryndamere',alive:true,dashKind:'hero_dash',tryndESpin:true,dashAngle:0,facing:0,dashProgress:0} as SnapshotPlayer;
test('spin uses eight real artwork frames, alternating attack and E at four headings',()=>{
  const frames=SPIN_FRAMES.map(frame=>spinAtlasFrame(frame,'down'));
  assert.deepEqual(frames.map(f=>f.direction),['down','down','right','right','up','up','left','left']);
  assert.deepEqual(frames.map(f=>f.pose),['castE','attack','castE','attack','castE','attack','castE','attack']);
  assert.deepEqual(spinAtlasFrame('walk1','up'),{pose:'walk1',direction:'up'});
});
test('Garen rotation ignores movement facing and Tryndamere spins only during E displacement',()=>{
  assert.deepEqual(swordSpin(garen,.12),swordSpin({...garen,facing:2.1},.12));
  assert.equal(swordSpin({...garen,skills:{E:{active:false}}} as SnapshotPlayer,.2),undefined);
  assert.equal(swordSpin({...trynd,dashKind:'knockback'},1),undefined);
  assert.equal(swordSpin({...trynd,tryndESpin:false},1),undefined);
  assert.equal(swordSpin({...trynd,tryndESpin:undefined},1),undefined);
  assert.equal(swordSpin({...trynd,dashKind:undefined},1),undefined);
  assert.equal(swordSpin({...trynd,alive:false},1),undefined);
  const frames=Array.from({length:8},(_,i)=>swordSpin({...trynd,dashProgress:i/8},0)!);
  assert.deepEqual(frames.map(f=>f.pose),SPIN_FRAMES);
  assert.equal(new Set(frames.map(f=>f.angle)).size,8);
});
test('rotating trail is bounded to filled tapered ribbons and sparks, not a stroked hit circle',()=>{
  const fills:number[]=[];let strokes=0;const ctx=new Proxy({globalAlpha:1} as CanvasRenderingContext2D,{get(t,k){
    if(k==='globalAlpha')return t.globalAlpha;
    if(k==='fill')return()=>fills.push(t.globalAlpha);
    if(k==='stroke')return()=>strokes++;
    return()=>{};
  }});
  drawSwordSpinTrail(ctx,swordSpin(garen,.1)!,10,20);
  assert.equal(fills.length,10);assert.equal(strokes,0);assert.ok(fills.every(a=>Number.isFinite(a)&&a>0&&a<1));
});
