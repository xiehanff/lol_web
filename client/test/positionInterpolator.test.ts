import {test} from 'node:test';
import assert from 'node:assert/strict';
import {PositionInterpolator} from '../src/positionInterpolator.ts';
const frame=(x:number)=>new Map([['p',{x,y:0,z:0}]]);
test('30Hz snapshots produce intermediate monotonic motion at 60Hz',()=>{
 const buffer=new PositionInterpolator(),out=new Map();
 let previous=0;
 const steps:number[]=[];
 for(let tick=0;tick<50;tick++){
   buffer.push(tick,frame(tick*8));
   for(let i=0;i<2;i++){
     buffer.advance(1/60,out);
     const x=out.get('p').x;
     if(tick>5)steps.push(x-previous);
     previous=x;
   }
 }
 assert.ok(steps.every(v=>v>2.8&&v<5.2),JSON.stringify(steps));
});
test('snaps teleports, removes disappeared entities and handles new match ticks',()=>{
 const buf=new PositionInterpolator(),out=new Map();
 buf.push(100,frame(100));buf.advance(1/60,out);
 buf.push(101,frame(110));buf.advance(1/60,out);
 buf.push(102,frame(900));buf.advance(1/60,out);
 assert.equal(out.get('p').x,900);
 buf.advance(1/60,out);assert.equal(out.get('p').x,900);
 buf.push(103,new Map());buf.advance(1/60,out);assert.equal(out.has('p'),false);
 buf.push(0,frame(170));buf.advance(1/60,out);assert.equal(out.get('p').x,170);
});
test('jitter increases remote interpolation buffer and stable arrival reduces it',()=>{
 const buf=new PositionInterpolator();let now=0;
 for(let i=0;i<30;i++){now+=i%2?63:4;buf.push(i,frame(i*8),now);}
 const jittered=buf.targetDelayTicks;assert.ok(jittered>2.5&&jittered<=4);
 for(let i=30;i<100;i++){now+=1000/30;buf.push(i,frame(i*8),now);}
 assert.ok(buf.targetDelayTicks<2.05);
});
