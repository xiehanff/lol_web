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


test('540ms burst bounds positional lag while new 30Hz frames continue to arrive',()=>{
 const buf=new PositionInterpolator(),out=new Map();
 for(let tick=0;tick<12;tick++){buf.push(tick,frame(tick*8),tick*1000/30);buf.advance(1/60,out);buf.advance(1/60,out);}
 for(let i=0;i<32;i++)buf.advance(1/60,out);
 let previous=out.get('p').x;
 for(let tick=12;tick<28;tick++)buf.push(tick,frame(tick*8),900);
 buf.advance(1/60,out);
 let next=out.get('p').x;
 assert.ok(next>=previous&&next-previous<=32.1,'excess history skip should be bounded: '+(next-previous));
 assert.ok(27-next/8<=12.001);
 previous=next;
 for(let tick=28;tick<62;tick++){
  buf.push(tick,frame(tick*8),900+(tick-27)*1000/30);
  for(let i=0;i<2;i++){
   buf.advance(1/60,out);next=out.get('p').x;
   assert.ok(next>=previous-1e-8,'remote playback rewound');
   assert.ok(next-previous<=8.01,'ordinary catch-up jumped more than one server tick: '+(next-previous));
   assert.ok(tick-next/8<=12.001);
   previous=next;
  }
 }
 assert.ok(61-previous/8<=buf.targetDelayTicks+1);
});
test('severe gaps and visibility resume discard stale positional history',()=>{
 for(const resume of [false,true]){
  const buf=new PositionInterpolator(),out=new Map();
  for(let tick=0;tick<20;tick++){buf.push(tick,frame(tick*3),tick*1000/30);buf.advance(1/60,out);buf.advance(1/60,out);}
  for(let tick=20;tick<70;tick++)buf.push(tick,frame(tick*3),tick*1000/30);
  if(resume)buf.resume();
  buf.advance(1/60,out);
  assert.ok(69-out.get('p').x/3<=4.001);
  if(resume)assert.equal(out.get('p').x,69*3);
 }
});

test('new projectiles hold their first visible point until delayed playback catches up',()=>{
 const buffer=new PositionInterpolator(),out=new Map();
 const shown:number[]=[];
 for(let tick=0;tick<14;tick++){
  const points=frame(tick*3);
  if(tick>=6)points.set('shot',{x:(tick-6)*30,y:0,z:0});
  buffer.push(tick,points);
  for(let i=0;i<2;i++){
   buffer.advance(1/60,out);
   if(out.has('shot'))shown.push(out.get('shot').x);
  }
 }
 assert.equal(shown[0],0);
 assert.ok(shown.every((x,i)=>i===0||x>=shown[i-1]-1e-8),JSON.stringify(shown));
 assert.ok(shown.at(-1)!>150);
});
test('reappearing projectile never replays motion from before a visibility gap',()=>{
 const buffer=new PositionInterpolator(),out=new Map();
 for(let tick=0;tick<14;tick++){
  const points=frame(tick*3);
  if(tick<5||tick>=6)points.set('shot',{x:tick<5?tick*12:65+(tick-6)*30,y:0,z:0});
  buffer.push(tick,points);
  for(let i=0;i<2;i++){
   buffer.advance(1/60,out);
   if(tick===5)assert.equal(out.has('shot'),false);
   if(tick>=6)assert.ok(out.get('shot').x>=65);
  }
 }
});
test('replacement spawn sample and match reset discard obsolete birth points',()=>{
 const buffer=new PositionInterpolator(),out=new Map();
 for(let tick=0;tick<10;tick++){buffer.push(tick,frame(tick));buffer.advance(1/60,out);}
 const points=frame(10);points.set('shot',{x:20,y:0,z:0});buffer.push(10,points);
 const corrected=frame(10);corrected.set('shot',{x:22,y:0,z:0});buffer.push(10,corrected);
 buffer.advance(1/60,out);assert.equal(out.get('shot').x,22);
 const nextMatch=frame(100);nextMatch.set('shot',{x:45,y:0,z:0});buffer.push(0,nextMatch);
 buffer.advance(1/60,out);assert.equal(out.get('shot').x,45);
});
test('fast projectiles stay monotonic under 4-tick jitter without triggering false teleport rewinds',()=>{
 const buffer=new PositionInterpolator(),out=new Map();
 for(let tick=0;tick<40;tick++){
  buffer.push(tick,frame(tick*3),tick*33.333+(tick%2?120:0));
  buffer.advance(1/60,out);buffer.advance(1/60,out);
 }
 assert.ok(buffer.targetDelayTicks>3.5);
 const shown:number[]=[];
 for(let tick=40;tick<54;tick++){
  const points=frame(tick*3);
  points.set('vayne_e',{x:Math.min(400,(tick-40)*(2000/30)),y:0,z:0});
  buffer.push(tick,points,tick*33.333+(tick%2?120:0));
  for(let i=0;i<2;i++){
   buffer.advance(1/60,out);
   if(out.has('vayne_e'))shown.push(out.get('vayne_e').x);
  }
 }
 assert.equal(shown[0],0);
 assert.ok(shown.every((x,i)=>i===0||x>=shown[i-1]-1e-8),JSON.stringify(shown));
 assert.equal(shown.at(-1),400);
});

test('125ms periodic bursts keep interpolation delay near maximum instead of collapsing',()=>{
 const buffer=new PositionInterpolator();let tick=0;
 for(let burst=0;burst<30;burst++){
  const at=burst*125;
  for(let b=0;b<4;b++){tick++;buffer.push(tick,frame(1000+tick*6),at);}
 }
 assert.ok(buffer.targetDelayTicks>=3.5,`expected delay near 4 ticks, got ${buffer.targetDelayTicks}`);
});
