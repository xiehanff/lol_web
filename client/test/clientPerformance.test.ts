import {test} from 'node:test';
import assert from 'node:assert/strict';
import {ClientPerformance} from '../src/clientPerformance.ts';
test('client distinguishes a long scheduling gap from expensive render work, captures ack and focus transitions',()=>{
 const p=new ClientPerformance();p.start(0);
 p.observeFrame(0,2,false);p.observeFrame(16,3,false);p.observeFrame(210,4,false);
 p.observeFocus();p.observeFocus();p.observeVisibility(true,210);p.observeVisibility(false,211);
 p.observeInput(1,200);p.observeSnapshot(230,10,1,6);p.observeSnapshot(330,13,1,2);p.observePing(90);
 const r=p.take(6000,false,true,12345)!;
 assert.equal(r.frameMaxMs,194);assert.equal(r.renderMaxMs,4);assert.equal(r.longFrames,1);
 assert.equal(r.snapshotGapMaxMs,100);assert.equal(r.snapshotWorkMaxMs,6);
 assert.equal(r.ackMaxMs,30);assert.equal(r.ackCount,1);assert.equal(r.focusChanges,2);assert.equal(r.visibilityChanges,2);
 assert.equal(r.clientTimeMs,12345);
 assert.equal(p.take(6001,false,true),null);
 p.stop();assert.equal(p.take(20000,false,true),null);
});

test('hidden duration and first resume frame do not contaminate foreground metrics',()=>{
 const p=new ClientPerformance();p.start(0);
 p.observeFrame(0,2,false);p.observeFrame(16,3,false);
 p.observeInput(1,20);p.observeSnapshot(20,1,0,2);
 p.observeVisibility(true,25);
 p.observeFrame(1000,100,true);p.observeSnapshot(1000,2,0,200);
 const hidden=p.take(6000,true,false)!;
 assert.equal(hidden.frameMaxMs,16);assert.equal(hidden.renderMaxMs,3);assert.equal(hidden.hiddenFrames,1);
 p.observeVisibility(false,40025);
 p.observeFrame(40030,2,false);p.observeSnapshot(40035,3,1,3);
 p.observeFrame(40046,2,false);p.observeFrame(40106,4,false);
 const active=p.take(40110,false,true)!;
 assert.equal(active.frameMaxMs,60);assert.equal(active.longFrames,1);assert.equal(active.backgroundResumes,1);
 assert.equal(active.backgroundResumeMaxMs,40005);assert.equal(active.snapshotGapMaxMs,0);assert.equal(active.ackCount,0);
});

test('16ms draw budget uses actual rendering work and ignores hidden intervals',()=>{
 const p=new ClientPerformance();p.start(0);for(let i=1;i<=100;i++)p.observeFrame(i*1000/60,i===100?24:i===99?16:4,false);
 const r=p.take(6000,false,true)!;assert.equal(r.renderP95Ms,4);assert.equal(r.renderP99Ms,16);assert.equal(r.renderMaxMs,24);assert.equal(r.renderOverBudgetFrames,2);
});

test('walking diagnostics report only bounded numeric aggregates, and reset on hidden frames',()=>{
 const p=new ClientPerformance();p.start(0);const a={x:100,y:0,z:0};
 for(const [i,x] of [100,103,103,101].entries()){
  p.observeMovement(false,true,{...a,x},a,0,i===2);p.observeFrame(i*16,2,false);
 }
 p.observeVisibility(true,70);p.observeMovement(true,true,a,a,0,true);p.observeFrame(80,2,true);
 const r=p.take(6000,true,false)!;assert.equal(r.walkFrames,3);assert.equal(r.walkStallFrames,1);assert.equal(r.walkReverseFrames,1);assert.equal(r.walkAuthorityErrorMax,3);assert.equal(r.remoteWalkBridgeFrames,1);
});
