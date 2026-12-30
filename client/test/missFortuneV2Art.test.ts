import test from 'node:test';
import assert from 'node:assert/strict';
import {drawMissFortuneV2Burst,MISS_FORTUNE_R_MAX_DROPS} from '../src/missFortuneV2Art';
import type {ActiveVfx} from '../src/renderer';

function record(){
 const calls:{op:string,args:unknown[]}[]=[],colors:string[]=[];
 const ctx=new Proxy({globalAlpha:1} as CanvasRenderingContext2D,{
   get(t,k){if(k==='globalAlpha')return t.globalAlpha;return(...args:unknown[])=>calls.push({op:String(k),args});},
   set(t,k,v){if(k==='fillStyle')colors.push(String(v));return Reflect.set(t,k,v);}
 });
 return {ctx,calls,colors};
}
const event:ActiveVfx={kind:'hero_cone',visual:'missfortune_r',x:100,y:200,angle:0,halfAngle:26*Math.PI/180,radius:500,life:.2,maxLife:.35,color:'#fff'};
test('Miss Fortune R draws twenty-four large red-orange round drops in staggered lanes',()=>{
 const e={...event},r=record();assert.ok(drawMissFortuneV2Burst(r.ctx,e,.5));assert.deepEqual(e,event);
 const cores=r.calls.filter(c=>c.op==='ellipse');assert.equal(cores.length,MISS_FORTUNE_R_MAX_DROPS);
 assert.ok(cores.every(c=>Number(c.args[2])>=3.3&&Number(c.args[3])>=2.5));
 assert.equal(r.colors.filter(c=>c==='#ff4027').length,MISS_FORTUNE_R_MAX_DROPS);
 assert.equal(r.colors.filter(c=>c==='#ffc34d').length,MISS_FORTUNE_R_MAX_DROPS);
 assert.equal(r.calls.some(c=>c.op==='stroke'||c.op==='strokeRect'),false);
 assert.equal(r.calls.filter(c=>c.op==='clip').length,0); // foot-plane clipping would cut off real muzzle
});
test('Miss Fortune R stays within the bounded count across the wave; no decorative pellets for warnings',()=>{
 for(const p of [0,.05,.25,.75,.99,1]){
  const r=record();assert.ok(drawMissFortuneV2Burst(r.ctx,event,p));
  assert.ok(r.calls.filter(c=>c.op==='ellipse').length<=MISS_FORTUNE_R_MAX_DROPS);
 }
 const r=record();assert.ok(drawMissFortuneV2Burst(r.ctx,{...event,telegraph:true},.5));assert.equal(r.calls.length,0);
});
