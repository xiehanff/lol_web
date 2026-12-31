import {test} from 'node:test';
import assert from 'node:assert/strict';
import {drawJannaChargeAim} from '../src/jannaEffects.ts';
import type {MapConfig,SnapshotPlayer,SnapshotZone} from '../src/protocol';
import {BRIDGE_LEFT,BRIDGE_RIGHT,BRIDGE_TOP,BRIDGE_BOTTOM} from '../../server/src/constants.ts';
const map={bridgeLeft:BRIDGE_LEFT,bridgeRight:BRIDGE_RIGHT,bridgeTop:BRIDGE_TOP,bridgeBottom:BRIDGE_BOTTOM} as MapConfig;
const rect=(x:number,y:number,angle:number)=>{
 const strokes:number[][]=[];
 const ctx=new Proxy({} as CanvasRenderingContext2D,{get(_t,k){
   if(k==='createLinearGradient')return()=>({addColorStop(){}});
   if(k==='strokeRect')return(...args:number[])=>strokes.push(args);
   return()=>{};
 }});
 const p={id:'p',championId:'janna',skills:{Q:{active:true,geometry:{kind:'line',range:320,corridorRadius:36}}}} as unknown as SnapshotPlayer;
 const z={ownerId:'p',visual:'janna_q_charge',x,y,radius:36,angle} as SnapshotZone;
 assert.ok(drawJannaChargeAim(ctx,p,[z],map));
 return strokes[0][2];
};
test('Janna charging near top/bottom wall matches ground tornado clipping',()=>{
 assert.ok(Math.abs(rect(2800,BRIDGE_TOP+22,-Math.PI/4)-22*Math.SQRT2)<1e-9);
 assert.ok(Math.abs(rect(2800,BRIDGE_BOTTOM-22,Math.PI/4)-22*Math.SQRT2)<1e-9);
 assert.equal(rect(2800,BRIDGE_TOP+22,0),320);
 assert.equal(rect(2800,BRIDGE_TOP+100,-Math.PI/2),64);
});
