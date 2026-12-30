import test from 'node:test';
import assert from 'node:assert/strict';
import {drawAsheVision} from '../src/asheV2Art.ts';
import {drawTryndV2Burst} from '../src/tryndV2Effects.ts';
import type {SnapshotZone} from '../src/protocol.ts';
import type {ActiveVfx} from '../src/renderer.ts';
function painter(){
 const strokes:string[]=[],fills:string[]=[];
 const ctx=new Proxy({strokeStyle:'#000',fillStyle:'#000',stroke(){strokes.push(this.strokeStyle)},fillRect(){fills.push(this.fillStyle)},createRadialGradient(){return {addColorStop(){}}}},{get(target,key){return Reflect.get(target,key)??(()=>{})}}) as unknown as CanvasRenderingContext2D;
 return {ctx,strokes,fills};
}
test('Ashe reveal pulse draws an icy blue ring instead of inherited black',()=>{
 const {ctx,strokes}=painter();
 assert.equal(drawAsheVision(ctx,{visual:'ashe_vision',x:0,y:0,radius:100,duration:2,remaining:1} as SnapshotZone,.5),true);
 assert.deepEqual(strokes,['#b6efff']);
});
test('Tryndamere spin impact alternates red and gold sparks without range arcs',()=>{
 const {ctx,strokes,fills}=painter();
 assert.equal(drawTryndV2Burst(ctx,{kind:'hero_area',visual:'tryndamere_e',x:0,y:0,radius:100} as ActiveVfx,.5),true);
 assert.equal(strokes.length,0);assert.ok(fills.includes('#d55f40'));assert.ok(fills.includes('#f5bf75'));
});
