import test from 'node:test';
import assert from 'node:assert/strict';
import {MapRenderer} from '../src/mapRenderer';
test('healing and respawn countdowns use a red label without changing the timer',()=>{
  const texts:{text:string;color:unknown}[]=[];
  const ctx={save(){},restore(){},beginPath(){},arc(){},fill(){},stroke(){},setLineDash(){},fillStyle:'',fillText(text:string){texts.push({text,color:this.fillStyle});}} as unknown as CanvasRenderingContext2D;
  const base={x:10,y:10,healingActive:false,available:false,healRadius:50,pickupRadius:20,healTimer:1.3,respawnIn:20};
  new MapRenderer().drawRelics(ctx,[{...base,healingActive:true},{...base}] as any,0,{left:0,right:100,top:0,bottom:100});
  assert.deepEqual(texts,[{text:'治疗 1.3s',color:'#f87171'},{text:'符文 20s',color:'#f87171'}]);
});
