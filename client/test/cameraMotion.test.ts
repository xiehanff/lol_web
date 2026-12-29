import {test} from 'node:test';
import assert from 'node:assert/strict';
import {CameraFollow,CameraShake,MAX_FOLLOW_SPEED} from '../src/cameraMotion.ts';
const view={x:1400,y:900},dt=1/60;
test('predicted normal walking stays directly locked with no second interpolation lag',()=>{
 const f=new CameraFollow();let p={x:500,y:300};
 for(let i=0;i<60;i++){const target={x:p.x+3,y:p.y-1};p=f.advance(p,target,dt,false,true,180,view);assert.deepEqual(p,target);}
});
test('30Hz dash positions drive continuous bounded 60Hz camera steps and settle without overshoot',()=>{
 const f=new CameraFollow();let p={x:500,y:300},max=0;
 for(let i=0;i<30;i++){const target={x:500+Math.floor(i/2)*40,y:300+Math.floor(i/2)*10};const prev=p;p=f.advance(p,target,dt,true,true,180,view);assert.ok(p.x>=prev.x&&p.x<=target.x);assert.ok(p.y>=prev.y&&p.y<=target.y);max=Math.max(max,Math.hypot(p.x-prev.x,p.y-prev.y));}
 assert.ok(max<=MAX_FOLLOW_SPEED*dt+1e-8);
 const end={x:1060,y:440};for(let i=0;i<90;i++){const prev=p;p=f.advance(p,end,dt,false,true,180,view);assert.ok(p.x>=prev.x&&p.x<=end.x);assert.ok(Math.hypot(p.x-prev.x,p.y-prev.y)<=MAX_FOLLOW_SPEED*dt+1e-8);}
 assert.deepEqual(p,end);
});
test('dash catchup returns to direct tracking even while the player keeps walking',()=>{
 const f=new CameraFollow();let p={x:600,y:300};p=f.advance(p,{x:900,y:300},dt,true,true,180,view);let target=900;
 for(let i=0;i<100;i++){target+=3;p=f.advance(p,{x:target,y:300},dt,false,true,180,view);}
 assert.equal(p.x,target);
});
test('respawn and truly distant jumps recenter rather than replaying stale camera motion',()=>{
 const f=new CameraFollow(),p={x:500,y:300};f.advance(p,p,dt,false,false,180,view);const spawn={x:4000,y:300};assert.deepEqual(f.advance(p,spawn,dt,false,true,180,view),spawn);
 const jump={x:6500,y:300};assert.deepEqual(f.advance(spawn,jump,dt,true,true,180,view),jump);
 f.reset();assert.deepEqual(f.advance(jump,{x:6503,y:300},dt,false,true,180,view),{x:6503,y:300});
});
test('impact shake is capped, decays and does not leak into the next effect',()=>{
 const shake=new CameraShake();shake.start(.35,11);let peak=0;
 for(let i=0;i<30;i++){const p=shake.advance(dt);peak=Math.max(peak,Math.abs(p.x),Math.abs(p.y));}
 assert.ok(peak<=4&&peak>0);assert.deepEqual(shake.advance(dt),{x:0,y:0});
 shake.start(.2,1);for(let i=0;i<15;i++){const p=shake.advance(dt);assert.ok(Math.abs(p.x)<=1&&Math.abs(p.y)<=1);}
});
