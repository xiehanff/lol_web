import {test} from 'node:test';
import assert from 'node:assert/strict';
import {shouldDrawAim} from '../src/renderAim.ts';
import {handleVfxEvent,vfxRenderMargin} from '../src/renderEffects.ts';
import {SoundEngine} from '../src/audio.ts';
import type {GameRenderer,ActiveVfx} from '../src/renderer.ts';
import type {SnapshotPlayer,VfxEvent} from '../src/protocol.ts';

const me={id:'p',championId:'vi',alive:true,x:100,y:100,team:'blue',radius:20,skills:{Q:{}}} as unknown as SnapshotPlayer;
const idle={aimedSkill:null,hoveredSkill:null,attackMoveMode:false,hoveredEnemyId:null,mouseInCanvas:true};
test('aim indicators trigger outside enemy tower range, including charge, mark, hover',()=>{
  assert.equal(shouldDrawAim(me,idle,[]),false);
  assert.equal(shouldDrawAim({...me,viQCharge:{active:true}} as SnapshotPlayer,idle,[]),true);
  assert.equal(shouldDrawAim({...me,championId:'pantheon',skills:{Q:{active:true}}} as SnapshotPlayer,idle,[]),true);
  assert.equal(shouldDrawAim({...me,championId:'leesin',skills:{Q:{markedCast:{targetId:'e',range:200}}}} as SnapshotPlayer,idle,[]),true);
  assert.equal(shouldDrawAim(me,{...idle,hoveredEnemyId:'e'},[]),true);
  assert.equal(shouldDrawAim({...me,alive:false},{...idle,hoveredEnemyId:'e'},[]),false);
});
test('transient visual lists are bounded and damage numbers separate',()=>{
  const owner={activeVfx:[],floatingTexts:[],getLocalPlayer:()=>me,audio:{playHit(){}},shake(){}} as unknown as GameRenderer;
  for(let i=0;i<1000;i++){
    handleVfxEvent(owner,{id:i,kind:'hero_area',x:100,y:100,telegraph:i===0});
    handleVfxEvent(owner,{id:i,kind:'dmg',x:100,y:100,text:'36'});
  }
  assert.equal(owner.activeVfx.length,128);assert.ok(owner.activeVfx[0].telegraph);
  assert.equal(owner.floatingTexts.length,96);
  assert.ok(new Set(owner.floatingTexts.map(f=>f.y)).size>1);
  assert.ok(vfxRenderMargin({visual:'garen_r',radius:30} as ActiveVfx)>=115);
});
test('suspended audio never schedules oscillators and resume denial is handled',async()=>{
  let resumes=0,oscillators=0;
  class Context {
    state='suspended';
    resume(){resumes++;return Promise.reject(Error('blocked'));}
    createOscillator(){oscillators++;throw Error('unexpected oscillator');}
  }
  const old=Object.getOwnPropertyDescriptor(globalThis,'window');
  Object.defineProperty(globalThis,'window',{configurable:true,value:{AudioContext:Context}});
  try{
    const audio=new SoundEngine();audio.playHit();audio.playHit();assert.equal(resumes,1);assert.equal(oscillators,0);
    await new Promise(r=>setTimeout(r,0));
    audio.setSuspended(true);audio.playHit();assert.equal(resumes,1);
    audio.setSuspended(false);audio.playHit();assert.equal(resumes,2);assert.equal(oscillators,0);
    await new Promise(r=>setTimeout(r,0));
  }finally{if(old)Object.defineProperty(globalThis,'window',old);else Reflect.deleteProperty(globalThis,'window');}
});
