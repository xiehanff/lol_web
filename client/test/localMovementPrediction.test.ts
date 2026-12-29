import {test} from 'node:test';
import assert from 'node:assert/strict';
import {LocalMovementPrediction} from '../src/localMovementPrediction.ts';
import type {MapConfig,SnapshotPlayer,SnapshotStructure} from '../src/protocol.ts';
const map={bridgeLeft:0,bridgeRight:1000,bridgeTop:0,bridgeBottom:1000} as MapConfig;
const p={x:100,y:100,z:0,radius:20,alive:true,anim:'idle',facing:0,stats:{ms:300}} as SnapshotPlayer;
const point={x:100,y:100,z:0};
test('immediate local walking before ack, capped prediction horizon and authoritative reconciliation',()=>{
 const predictor=new LocalMovementPrediction();
 predictor.observe({allowed:true,target:null},0,p);
 predictor.input({type:'move',x:900,y:100},1);
 const first=predictor.advance(1/60,p,map,[]);
 assert.ok(first.x>100);assert.equal(predictor.pose(p).anim,'walk');
 let last=first;
 for(let i=0;i<10;i++)last=predictor.advance(1/60,p,map,[]);
 assert.ok(last.x<=136);
 const moved={...p,x:110,anim:'walk' as const};
 predictor.observe({allowed:true,target:{x:900,y:100}},1,moved);
 assert.ok(predictor.advance(1/60,moved,map,[]).x<146);
 predictor.input({type:'stop'},2);
 const stop=predictor.advance(1/60,moved,map,[]);
 assert.equal(predictor.advance(1/60,moved,map,[]).x,stop.x);
 predictor.observe({allowed:true,target:null},2,{...moved,anim:'idle'});
 for(let i=0;i<12;i++)last=predictor.advance(1/60,{...moved,anim:'idle'},map,[]);
 assert.ok(Math.abs(last.x-110)<1);
});
test('never predicts through structures, crowd control, expired unconfirmed input or teleport',()=>{
 const predictor=new LocalMovementPrediction();
 predictor.observe({allowed:true,target:null},0,p);
 predictor.input({type:'move',x:900,y:100},1);
 assert.deepEqual(predictor.advance(.1,p,map,[{x:140,y:100,radius:20,alive:true} as SnapshotStructure]),point);
 predictor.observe({allowed:false,target:null},1,p);
 assert.deepEqual(predictor.advance(.02,p,map,[]),point);
 predictor.observe({allowed:true,target:null},1,p);
 predictor.input({type:'move',x:900,y:100},2);
 assert.deepEqual(predictor.advance(.3,p,map,[]),point);
 const teleported={...p,x:800};
 predictor.observe({allowed:true,target:null},2,teleported);
 assert.deepEqual(predictor.advance(.02,teleported,map,[]),{x:800,y:100,z:0});
});

test('leaving prediction settles toward latest authority instead of jumping back to remote history',()=>{
 const me={...p,x:200,stats:{...p.stats,ms:260},anim:'walk' as const};
 for(const trigger of ['attack','cast','stun']){
  const predictor=new LocalMovementPrediction();
  predictor.observe({allowed:true,target:{x:900,y:100}},0,me);
  let shown=point;
  for(let i=0;i<12;i++)shown=predictor.advance(1/60,me,map,[]);
  const before=shown.x;
  if(trigger==='attack'||trigger==='cast')predictor.input({type:trigger},1);
  if(trigger==='stun')predictor.observe({allowed:false,target:null},0,{...me,anim:'idle',statuses:[{kind:'stun'}]});
  shown=predictor.advance(1/60,me,map,[]);
  assert.ok(shown.x>=me.x&&shown.x<before,trigger+': '+shown.x);
  assert.ok(before-shown.x<15,trigger+': '+(before-shown.x));
 }
});
test('dash interpolates one authority tick; death and respawn snap',()=>{
 const predictor=new LocalMovementPrediction();
 predictor.observe({allowed:true,target:{x:900,y:100}},0,p);
 predictor.advance(.08,p,map,[]);
 const dash={...p,x:155,anim:'dash' as const,dashKind:'hero_dash' as const};
 predictor.observe({allowed:false,target:null},1,dash);
 const mid=predictor.advance(1/60,dash,map,[]).x;
 assert.ok(mid>100&&mid<155);
 assert.equal(predictor.advance(1/60,dash,map,[]).x,155);
 const dead={...dash,alive:false};predictor.observe({allowed:false,target:null},1,dead);
 assert.equal(predictor.advance(1/60,dead,map,[]).x,155);
 const revived={...p,x:800};predictor.observe({allowed:true,target:null},1,revived);
 assert.equal(predictor.advance(1/60,revived,map,[]).x,800);
});


test('confirmed walking remains monotonic during a 540ms delivery stall and old snapshots catching up',()=>{
 const predictor=new LocalMovementPrediction(),target={x:900,y:100};
 let authority={...p,anim:'walk' as const};
 predictor.observe({allowed:true,target},0,authority);
 let previous=authority.x;
 // A real logged delay was 540.9ms. No new packets during this interval.
 for(let i=0;i<33;i++){
  const pos=predictor.advance(1/60,authority,map,[]);
  assert.ok(pos.x>=previous-1e-8,'stale movement rewound '+(previous-pos.x));
  assert.ok(pos.x<=authority.x+authority.stats.ms*.25+1e-8);
  previous=pos.x;
 }
 const held=previous;
 assert.ok(held-authority.x>60,'confirmed walk should cover a bounded larger gap');
 // TCP delivers the delayed snapshots in order, but burst timing is uneven.
 for(let i=1;i<=16;i++){
  authority={...authority,x:100+i*10};
  predictor.observe({allowed:true,target},0,authority);
  const pos=predictor.advance(1/240,authority,map,[]);
  assert.ok(pos.x>=previous-1e-8,'old queued frame dragged local hero backward');
  previous=pos.x;
 }
 assert.ok(previous>held);
});
test('new direction, authoritative stop and collision still win over cosmetic walking',()=>{
 const predictor=new LocalMovementPrediction(),target={x:900,y:100};
 predictor.observe({allowed:true,target},0,p);
 let previous=100;
 for(let i=0;i<20;i++)previous=predictor.advance(1/60,p,map,[]).x;
 const turn={...p,x:110};
 predictor.observe({allowed:true,target:{x:0,y:100}},0,turn);
 const moved=predictor.advance(1/60,turn,map,[]);
 assert.ok(moved.x<previous);
 predictor.observe({allowed:false,target:null},0,turn);
 for(let i=0;i<20;i++)predictor.advance(1/60,turn,map,[]);
 assert.ok(Math.abs(predictor.advance(1/60,turn,map,[]).x-turn.x)<1);
 const obstacle={x:145,y:100,radius:20,alive:true} as SnapshotStructure;
 predictor.observe({allowed:true,target},0,turn);
 assert.ok(predictor.advance(.1,turn,map,[obstacle]).x<=turn.x+.5);
});

test('repeated nearby forward destinations preserve the safe confirmed preview',()=>{
 const g=new LocalMovementPrediction(),target={x:900,y:100};
 g.observe({allowed:true,target},0,p);
 let previous=p.x;for(let i=0;i<33;i++)previous=g.advance(1/60,p,map,[]).x;
 for(let i=1;i<=6;i++){
  g.input({type:'move',x:900+i,y:100+i},i);
  const next=g.advance(1/60,p,map,[]);
  assert.ok(next.x>=previous-1e-8,'same-direction click rewound the hero');
  assert.ok(next.x-p.x<=80.01);
  previous=next.x;
 }
 // A deliberate reversal must still work.
 g.input({type:'move',x:20,y:100},7);
 assert.ok(g.advance(1/60,p,map,[]).x<previous);
});
test('fast walking is spatially bounded and ordinary stop reconciles without a hard snap',()=>{
 const g=new LocalMovementPrediction(),me={...p,stats:{ms:500}};
 g.observe({allowed:true,target:{x:900,y:100}},0,me);
 let old=me.x;for(let i=0;i<33;i++)old=g.advance(1/60,me,map,[]).x;
 assert.ok(old-me.x<=80.01&&old-me.x>70);
 g.input({type:'stop'},1);g.observe({allowed:true,target:null},1,me);
 const first=g.advance(1/60,me,map,[]);
 assert.ok(first.x>me.x&&old-first.x<=500*2/60+.01);
 for(let i=0;i<35;i++)g.advance(1/60,me,map,[]);
 assert.ok(Math.abs(g.advance(1/60,me,map,[]).x-me.x)<.5);
});
test('late input acknowledgement does not freeze fresh authoritative movement',()=>{
 const g=new LocalMovementPrediction(),target={x:900,y:100};
 g.observe({allowed:true,target},0,p);
 g.input({type:'move',x:800,y:100},1);
 let pos={x:100,y:100,z:0};
 for(let tick=1;tick<=45;tick++){
  const me={...p,x:100+tick*10,anim:'walk' as const};
  g.observe({allowed:true,target},0,me); // seq 1 is still pending
  for(let i=0;i<2;i++)pos=g.advance(1/60,me,map,[]);
 }
 assert.ok(pos.x>530&&pos.x<550.1,'fresh authority drift: '+pos.x);
 // Stop also cannot freeze indefinitely when its ack is delayed.
 g.input({type:'stop'},2);
 for(let tick=46;tick<=60;tick++){
  const me={...p,x:100+tick*10,anim:'walk' as const};
  g.observe({allowed:true,target},0,me);
  for(let i=0;i<2;i++)pos=g.advance(1/60,me,map,[]);
 }
 assert.ok(pos.x>680&&pos.x<=700.1,'expired stop drift: '+pos.x);
});
test('a near-tower prediction converges smoothly on the legal side, without crossing its hull',()=>{
 const g=new LocalMovementPrediction(),me={...p,x:200,stats:{ms:300}};
 const tower={x:290,y:100,radius:20,alive:true} as SnapshotStructure;
 g.observe({allowed:true,target:{x:900,y:100}},0,me);
 let previous=me.x;
 for(let i=0;i<12;i++){
  const next=g.advance(1/60,me,map,[tower]);
  assert.ok(next.x<=tower.x-tower.radius-me.radius);
  assert.ok(Math.abs(next.x-previous)<=300*2/60+.01);
  previous=next.x;
 }
 g.observe({allowed:true,target:null},0,me);
 const first=g.advance(1/60,me,map,[tower]);
 assert.ok(Math.abs(first.x-previous)<=300*2/60+.01);
 for(let i=0;i<30;i++)g.advance(1/60,me,map,[tower]);
 assert.ok(Math.abs(g.advance(1/60,me,map,[tower]).x-me.x)<.5);
});

test('confirmed stride stays near walking speed across 30Hz snapshots and repeated forward clicks',()=>{
  const g=new LocalMovementPrediction(),target={x:1200,y:100};let me={...p,x:100,stats:{...p.stats,ms:186},anim:'walk' as const};
  g.observe({allowed:true,target},0,me);let previous=me.x,seq=0;
  for(let frame=1;frame<=180;frame++){
    if(frame%6===0)g.input({type:'move',x:1200+(frame%12?1:2),y:100},++seq);
    if(frame%2===0){me={...me,x:me.x+186/30};g.observe({allowed:true,target},seq,me);}
    const next=g.advance(1/60,me,map,[]).x,delta=next-previous;
    if(frame>10){assert.ok(delta>1.8&&delta<4.3,'uneven stride: '+delta);}
    previous=next;
  }
});

test('unconfirmed reverse move respects the 120ms cap even while an older walk target is confirmed',()=>{
  const g=new LocalMovementPrediction(),me={...p,x:300,stats:{...p.stats,ms:300},anim:'walk' as const};
  g.observe({allowed:true,target:{x:900,y:100}},0,me);
  g.advance(1/60,me,map,[]);
  g.input({type:'move',x:20,y:100},1);
  let shown=me;
  for(let i=0;i<14;i++)shown=g.advance(1/60,me,map,[]);
  assert.ok(me.x-shown.x<=300*.12+1e-6,'unconfirmed reversal exceeded 120ms cap: '+(me.x-shown.x));
});

test('continuous dash has a nonzero stride on every 60Hz frame, then lands exactly',()=>{
 const g=new LocalMovementPrediction();g.observe({allowed:true,target:null},0,p);g.advance(1/60,p,map,[]);
 let previous=100;
 for(let tick=1;tick<=6;tick++){
  const dash={...p,x:100+tick*40,anim:'dash' as const,dashKind:'hero_dash' as const};
  g.observe({allowed:false,target:null},tick,dash);
  for(let i=0;i<2;i++){const x=g.advance(1/60,dash,map,[]).x;assert.equal(x-previous,20);previous=x;}
 }
 const landed={...p,x:350};g.observe({allowed:true,target:null},7,landed);
 assert.equal(g.advance(1/60,landed,map,[]).x,345);assert.equal(g.advance(1/60,landed,map,[]).x,350);
});

test('mobile cast keeps its authored action pose during predicted walking',()=>{
 const g=new LocalMovementPrediction(),me={...p,anim:'cast' as const,castSkill:'R' as const};
 g.observe({allowed:true,target:{x:900,y:100}},0,me);g.advance(1/60,me,map,[]);
 assert.equal(g.pose(me).anim,'cast');assert.equal(g.pose(me).castSkill,'R');
});

test('missed authority ticks during a continuous dash do not turn the segment into a teleport',()=>{
 const g=new LocalMovementPrediction();
 g.observe({allowed:true,target:null},0,p,100);
 const first={...p,x:140,anim:'dash' as const,dashKind:'hero_dash' as const,dashProgress:.2};
 g.observe({allowed:false,target:null},0,first,101);
 g.advance(1/60,first,map,[]);assert.equal(g.advance(1/60,first,map,[]).x,140);
 const skipped={...first,x:260,dashProgress:.8};
 g.observe({allowed:false,target:null},0,skipped,104);
 let x=140;
 for(let i=0;i<6;i++){
  const next=g.advance(1/60,skipped,map,[]).x;
  assert.ok(next>x&&next-x<=20.000001,'unexpected stride: '+(next-x));x=next;
 }
 assert.equal(x,260);
 const landed={...p,x:360};
 g.observe({allowed:true,target:null},0,landed,107);
 const mid=g.advance(1/60,landed,map,[]).x;
 assert.ok(mid>260&&mid<360,'missed final dash ticks must interpolate');
 // Receiving another idle packet at the landing position cannot interrupt playback.
 g.observe({allowed:true,target:null},0,landed,108);
 for(let i=0;i<6;i++)x=g.advance(1/60,landed,map,[]).x;
 assert.equal(x,360);
});

test('ordinary teleports and implausibly large forced position changes still snap after a packet gap',()=>{
 const g=new LocalMovementPrediction();
 g.observe({allowed:true,target:null},0,p,100);
 const flash={...p,x:400};
 g.observe({allowed:true,target:null},1,flash,104);
 assert.equal(g.advance(1/60,flash,map,[]).x,400);
 const dash={...flash,x:440,anim:'dash' as const,dashKind:'hero_dash' as const};
 g.observe({allowed:false,target:null},1,dash,105);
 g.advance(1/60,dash,map,[]);g.advance(1/60,dash,map,[]);
 const jump={...dash,x:900};
 g.observe({allowed:false,target:null},1,jump,108);
 assert.equal(g.advance(1/60,jump,map,[]).x,900);
 const dead={...jump,alive:false};
 g.observe({allowed:false,target:null},1,dead,109);
 assert.equal(g.advance(1/60,dead,map,[]).x,900);
 g.observe({allowed:true,target:null},1,p,115);
 assert.equal(g.advance(1/60,p,map,[]).x,100);
});

test('a dash first seen after skipped ticks interpolates, but a stale forced sample rebases',()=>{
 const g=new LocalMovementPrediction();g.observe({allowed:true,target:null},0,p,100);
 const dash={...p,x:220,anim:'dash' as const,dashKind:'hero_dash' as const,dashProgress:.6};
 g.observe({allowed:false,target:null},1,dash,103);
 assert.equal(g.advance(1/60,dash,map,[]).x,120);
 // At this age, keeping a remote-style replay of the long stale path hurts responsiveness.
 const stale={...dash,x:540};
 g.observe({allowed:false,target:null},1,stale,113);
 assert.equal(g.advance(1/60,stale,map,[]).x,540);
});

test('fresh snapshots during skipped-tick interpolation preserve a continuous stride',()=>{
 const g=new LocalMovementPrediction();g.observe({allowed:true,target:null},0,p,100);
 const first={...p,x:140,anim:'dash' as const,dashKind:'hero_dash' as const};
 g.observe({allowed:false,target:null},1,first,101);
 g.advance(1/60,first,map,[]);g.advance(1/60,first,map,[]);
 const gap={...first,x:260};
 g.observe({allowed:false,target:null},1,gap,104);
 assert.equal(g.advance(1/60,gap,map,[]).x,160);
 assert.equal(g.advance(1/60,gap,map,[]).x,180);
 const fresh={...gap,x:300};
 g.observe({allowed:false,target:null},1,fresh,105);
 assert.equal(g.advance(1/60,fresh,map,[]).x,200);
 assert.equal(g.advance(1/60,fresh,map,[]).x,220);
 const latest={...fresh,x:340};
 g.observe({allowed:false,target:null},1,latest,106);
 assert.equal(g.advance(1/60,latest,map,[]).x,240);
 // Duplicate authority may update state but must not restart a path already being played.
 g.observe({allowed:false,target:null},1,latest,106);
 assert.equal(g.advance(1/60,latest,map,[]).x,260);
 for(let i=0;i<4;i++)g.advance(1/60,latest,map,[]);
 assert.equal(g.advance(1/60,latest,map,[]).x,340);
});
