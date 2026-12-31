import {test} from 'node:test';
import assert from 'node:assert/strict';
import {encode,decode} from '@msgpack/msgpack';
import {SnapshotReceiver,SnapshotSender,TickDiffCache} from './snapshotDelta.mjs';
const snap=(tick,players=[],extra={})=>({type:'snapshot',tick,players,structures:[],minions:[],
  effects:[],projectiles:[],relics:[],time:tick/30,...extra});
const transmit=(sender,receiver,snapshot)=>{
  const p=sender.prepare(snapshot);const encoded=encode(p.packet);
  p.commit();return receiver.receive(decode(encoded));
};
test('keyframe plus field deltas round-trip exact snapshots, including removals, reordering, and frame events',()=>{
  const s=new SnapshotSender(),r=new SnapshotReceiver();
  const a={id:'a',x:0,shield:9,statuses:[{kind:'slow',remaining:2}],hidden:null};
  const b={id:'b',x:8,facing:2};
  const frames=[
    snap(1,[a,b],{projectileEnds:[{id:'pr1'}],effects:[{id:1}]}),
    snap(2,[{...b,x:9},{id:'a',x:3,statuses:[]}],{zones:[],effects:[{id:2}]}),
    snap(3,[{id:'b',x:10},{id:'c',x:2}],{projectiles:[{id:'pr2',x:1}]}),
    snap(4,[{id:'c',x:2},{id:'b',x:10}],{projectiles:[]}),
  ];
  for(const f of frames)assert.deepEqual(transmit(s,r,f),f);
});
test('dropped or wrong baseline delta is never applied; next keyframe recovers',()=>{
  const s=new SnapshotSender(4),r=new SnapshotReceiver();
  assert.deepEqual(transmit(s,r,snap(1)),snap(1));
  const lost=s.prepare(snap(2,[{id:'hidden',x:7}]));lost.commit();
  assert.equal(transmit(s,r,snap(3)),undefined);
  assert.equal(transmit(s,r,snap(4)),undefined);
  assert.deepEqual(transmit(s,r,snap(5,[{id:'new',x:8}])),snap(5,[{id:'new',x:8}]));
  assert.equal(r.receive(lost.packet),undefined);
});
test('server-side WS skips do not advance the baseline or erase critical event fields',()=>{
  const s=new SnapshotSender(),r=new SnapshotReceiver();
  transmit(s,r,snap(1));
  s.prepare(snap(2,[{id:'unseen',x:9}])); // no commit if backpressure skip
  const next=snap(3,[{id:'visible',x:9}],{projectileEnds:[{id:'ended'}]});
  assert.deepEqual(transmit(s,r,next),next);
  assert.deepEqual(transmit(s,r,snap(4)),snap(4));
});
test('new room epoch accepts tick reset and rejects stale packets',()=>{
  const s=new SnapshotSender(),r=new SnapshotReceiver();
  s.reset(1);const old=s.prepare(snap(10,[{id:'old'}]));old.commit();r.receive(old.packet);
  s.reset(2);assert.deepEqual(transmit(s,r,snap(1)),snap(1));
  assert.equal(r.receive(old.packet),undefined);
});
test('fog removes complete entity, reappearance creates full row rather than filling stale fields',()=>{
  const s=new SnapshotSender(),r=new SnapshotReceiver();
  transmit(s,r,snap(1,[{id:'enemy',x:3,heroMark:'lee',shield:5}]));
  assert.deepEqual(transmit(s,r,snap(2,[])).players,[]);
  assert.deepEqual(transmit(s,r,snap(3,[{id:'enemy',x:20}])).players,[{id:'enemy',x:20}]);
});

import {compactPacket,expandPacket} from './compactDelta.mjs';
test('compact binary schema preserves unknown names, entity IDs, order and optional removals',()=>{
 const s=new SnapshotSender(),r=new SnapshotReceiver();
 const frames=[snap(1,[{id:'p_1',x:4,unknownField:'x'},{id:'m_42',hp:5},{id:7,other:3}]),
   snap(2,[{id:7,other:5},{id:'p_1',x:8},{id:'m_42',hp:4}]),
   snap(3,[{id:'m_42',hp:4},{id:'z_201',x:3}])];
 for(const frame of frames){const p=s.prepare(frame);p.commit();assert.deepEqual(r.receive(expandPacket(decode(encode(compactPacket(p.packet))))),frame);}
});

test('tick-local shared DTO cache never reuses a different viewer-specific mark or optional field',()=>{
 const a=new SnapshotSender(),b=new SnapshotSender(),ra=new SnapshotReceiver(),rb=new SnapshotReceiver();
 const common={id:'p_2',x:1},marked={...common,heroMark:'snowball'};
 const firstA=snap(1,[common]),firstB=snap(1,[marked]);
 transmit(a,ra,firstA);transmit(b,rb,firstB);
 const cache=new TickDiffCache(),row={id:'p_2',x:2};
 const nextA=snap(2,[row]),nextB=snap(2,[row]);
 const pa=a.prepare(nextA,cache),pb=b.prepare(nextB,cache);
 assert.deepEqual(ra.receive(decode(encode(pa.packet))),nextA);
 assert.deepEqual(rb.receive(decode(encode(pb.packet))),nextB);
});

test('skills child fields and status timers update without resending geometry, ranks or untouched slots',()=>{
 const s=new SnapshotSender(),r=new SnapshotReceiver(),cache=new TickDiffCache();
 const geometry={kind:'line',range:380,width:28};
 const first=snap(1,[{id:'p_1',skills:{Q:{rank:5,cd:1,geometry,markedCast:{targetId:'p_2'}},W:{rank:3,cd:0}},statuses:[{kind:'slow',remaining:3,amount:10}]}]);
 const next=snap(2,[{id:'p_1',skills:{Q:{rank:5,cd:.97,geometry},W:{rank:3,cd:0}},statuses:[{kind:'slow',remaining:2.97}]}]);
 transmit(s,r,first);
 const p=s.prepare(next,cache);
 const row=p.packet[4][1].players[1][0];
 assert.equal(row[1].skills,undefined);
 assert.equal(row[1].statuses,undefined);
 assert.deepEqual(JSON.parse(JSON.stringify(row[3].skills)),['O',[{},[],{Q:['O',[{cd:.97},['markedCast']]]}]]);
 assert.deepEqual(JSON.parse(JSON.stringify(row[3].statuses)),['A',[[0,[{remaining:2.97},['amount']]]]]);
 const encoded=encode(compactPacket(p.packet));p.commit();
 assert.deepEqual(r.receive(expandPacket(decode(encoded))),next);
 assert.equal(cache.mapsBuilt,0);
 assert.ok(cache.stableArrays>=1);
});
test('keyframe resync is immediate and one-shot on chain break; stale frames do not request another',()=>{
 const s=new SnapshotSender(),r=new SnapshotReceiver();s.reset(4);
 transmit(s,r,snap(1));
 const lost=s.prepare(snap(2));lost.commit();
 assert.equal(transmit(s,r,snap(3)),undefined);
 assert.equal(r.needKeyframe,true);assert.deepEqual(r.takeKeyframeRequest(),{epoch:4,lastTick:1});
 assert.equal(r.takeKeyframeRequest(),undefined);
 s.forceKeyframe(4);
 const p=s.prepare(snap(4));assert.equal(p.packet[0],'K');p.commit();
 assert.deepEqual(r.receive(JSON.parse(JSON.stringify(p.packet))),snap(4));
 assert.equal(r.needKeyframe,false);
 assert.equal(r.receive(lost.packet),undefined);
 assert.equal(r.takeKeyframeRequest(),undefined);
});
test('direct DTO undefined fields match actual JSON omissions and remove old fields',()=>{
 const s=new SnapshotSender(),r=new SnapshotReceiver();
 const first=snap(1,[{id:'p_1',skills:{Q:{rank:1,cd:1,optional:undefined}},shield:9,maybe:undefined}]);
 let p=s.prepare(first);p.commit();
 assert.deepEqual(r.receive(JSON.parse(JSON.stringify(p.packet))),JSON.parse(JSON.stringify(first)));
 const next=snap(2,[{id:'p_1',skills:{Q:{rank:1,cd:.97,optional:undefined}},shield:undefined,maybe:undefined}]);
 p=s.prepare(next,new TickDiffCache());p.commit();
 assert.deepEqual(r.receive(JSON.parse(JSON.stringify(p.packet))),JSON.parse(JSON.stringify(next)));
});
test('structured collection stable path avoids entity index maps; membership changes are correctly indexed',()=>{
 const s=new SnapshotSender(),r=new SnapshotReceiver();
 transmit(s,r,snap(1,[{id:'p_1',x:1},{id:'p_2',x:2}]));
 let cache=new TickDiffCache(),next=snap(2,[{id:'p_1',x:2},{id:'p_2',x:3}]);
 let p=s.prepare(next,cache);p.commit();assert.equal(cache.mapsBuilt,0);assert.deepEqual(r.receive(JSON.parse(JSON.stringify(p.packet))),next);
 cache=new TickDiffCache();next=snap(3,[{id:'p_2',x:4},{id:'p_3',x:5}]);
 p=s.prepare(next,cache);p.commit();assert.equal(cache.mapsBuilt,2);assert.deepEqual(r.receive(JSON.parse(JSON.stringify(p.packet))),next);
});
test('compact dictionary includes actual proj_, zone_ and shot_ IDs and checks version on keyframes/deltas',()=>{
 const s=new SnapshotSender(),r=new SnapshotReceiver();
 const first=snap(1,[],{projectiles:[{id:'proj_7',x:1},{id:'shot_9',x:2}],zones:[{id:'zone_1',x:1}]});
 const p=s.prepare(first);p.commit();assert.deepEqual(r.receive(expandPacket(decode(encode(compactPacket(p.packet))))),first);
 const next=snap(2,[],{projectiles:[{id:'proj_7',x:2},{id:'shot_9',x:3}],zones:[{id:'zone_1',x:2}]});
 const d=s.prepare(next);d.commit();const c=compactPacket(d.packet);
 assert.ok(c[6][1].every(([,rows])=>rows[1].every(([id])=>Number.isInteger(id)&&id<0)));
 assert.deepEqual(r.receive(expandPacket(decode(encode(c)))),next);
 assert.throws(()=>expandPacket(['C',999,...p.packet]),/unsupported compact dictionary/);
});

test('whole shared collection pair is diffed once without conflating viewer-specific arrays',()=>{
 const s=new SnapshotSender(),t=new SnapshotSender(),u=new SnapshotSender(),r=new SnapshotReceiver(),q=new SnapshotReceiver(),v=new SnapshotReceiver();
 const shared=[{id:'p_1',x:1}];
 for(const [sender,receiver] of [[s,r],[t,q],[u,v]])transmit(sender,receiver,snap(1,shared));
 const next=[{id:'p_1',x:2}],personal=[{id:'p_1',x:2,lastHit:true}],cache=new TickDiffCache();
 for(const [sender,receiver,rows] of [[s,r,next],[t,q,next],[u,v,personal]]){
  const expected=snap(2,rows),p=sender.prepare(expected,cache);p.commit();
  assert.deepEqual(receiver.receive(JSON.parse(JSON.stringify(p.packet))),expected);
 }
 assert.ok(cache.collectionHits>=1);assert.equal(cache.mapsBuilt,0);
});

import {DeltaJsonCache,serializeDeltaJson} from './deltaJson.mjs';
test('fragment serialization is identical to native JSON and reuses shared rows without viewer leakage',()=>{
 const sender1=new SnapshotSender(),sender2=new SnapshotSender(),receiver1=new SnapshotReceiver(),receiver2=new SnapshotReceiver();
 const shared={id:'p_1',x:0,skills:{Q:{cd:2}}};
 for(const [s,r] of [[sender1,receiver1],[sender2,receiver2]])transmit(s,r,snap(1,[shared]));
 const same={id:'p_1',x:3,skills:{Q:{cd:1.97}}},personal={id:'p_2',lastHit:true};
 const cache=new TickDiffCache(),wire=new DeltaJsonCache();
 for(const [sender,receiver,rows] of [[sender1,receiver1,[same]],[sender2,receiver2,[same,personal]]]){
  const expected=snap(2,rows),p=sender.prepare(expected,cache);p.commit();
  const encoded=serializeDeltaJson(p.packet,wire);
  assert.equal(encoded,JSON.stringify(p.packet));assert.deepEqual(receiver.receive(JSON.parse(encoded)),expected);
 }
 assert.ok(wire.rowHits>=1);
});

import {registerCollectionView} from './snapshotDelta.mjs';
test('sparse per-view collection overlay reuses common changes and emits personalized removals without leakage',()=>{
 const a=new SnapshotSender(),b=new SnapshotSender(),ra=new SnapshotReceiver(),rb=new SnapshotReceiver();
 const base1=[{id:'m_1',x:1},{id:'m_2',x:3},{id:'m_3',x:4}],base2=[{id:'m_1',x:2},{id:'m_2',x:4},{id:'m_3',x:4}];
 const a1=base1.slice();a1[0]={...base1[0],lastHit:true};registerCollectionView(a1,base1,[0]);
 const b1=base1.slice();b1[1]={...base1[1],heroMark:'snowball'};registerCollectionView(b1,base1,[1]);
 const a2=base2.slice();a2[2]={...base2[2],lastHit:true};registerCollectionView(a2,base2,[2]);
 const b2=base2.slice();b2[1]={...base2[1],heroMark:'lee'};registerCollectionView(b2,base2,[1]);
 const state=(tick,minions)=>snap(tick,[],{minions});
 transmit(a,ra,state(1,a1));transmit(b,rb,state(1,b1));
 const cache=new TickDiffCache();
 for(const [s,r,rows] of [[a,ra,a2],[b,rb,b2]]){
  const next=state(2,rows),wire=s.prepare(next,cache);wire.commit();
  assert.deepEqual(r.receive(JSON.parse(JSON.stringify(wire.packet))),next);
 }
 assert.equal(cache.overlayCollections,2);assert.equal(cache.overlayRowsCompared,3);assert.equal(cache.mapsBuilt,0);
 // Despawn/reorder forces a generic keyed-array fallback.
 const base3=[{id:'m_3',x:5},{id:'m_1',x:3},{id:'m_4',x:1}],a3=base3.slice();
 a3[1]={...base3[1],lastHit:true};registerCollectionView(a3,base3,[1]);
 const next=state(3,a3),p=a.prepare(next,new TickDiffCache());p.commit();assert.deepEqual(ra.receive(JSON.parse(JSON.stringify(p.packet))),next);
});
test('overlay metadata rejects undeclared private rows and identity changes',()=>{
 const base=[{id:'m_1',x:1},{id:'m_2',x:2}];
 const bad=base.slice();bad[1]={...base[1],lastHit:true};
 assert.throws(()=>registerCollectionView(bad,base,[]),/undeclared/);
 assert.throws(()=>registerCollectionView([{id:'m_3',x:1},base[1]],base,[0]),/identity/);
});

import {registerCommonCollection} from './snapshotDelta.mjs';
test('whole common array direct compare skips per-row cache, while sparse overlays still isolate private data',()=>{
 const a=new SnapshotSender(),b=new SnapshotSender(),ra=new SnapshotReceiver(),rb=new SnapshotReceiver();
 const base1=[{id:'m_1',x:1},{id:'m_2',x:3}],base2=[{id:'m_1',x:2},{id:'m_2',x:4}];
 registerCommonCollection(base1);registerCommonCollection(base2);
 const own2=base2.slice();own2[0]={...base2[0],lastHit:true};registerCollectionView(own2,base2,[0]);
 const state=(tick,minions)=>snap(tick,[],{minions});
 transmit(a,ra,state(1,base1));transmit(b,rb,state(1,base1));
 const c=new TickDiffCache();
 for(const [s,r,rows] of [[a,ra,base2],[b,rb,own2]]){
  const next=state(2,rows),p=s.prepare(next,c);p.commit();assert.deepEqual(r.receive(JSON.parse(JSON.stringify(p.packet))),next);
 }
 assert.equal(c.directCommonRows,2);assert.equal(c.overlayRowsCompared,1);assert.equal(c.mapsBuilt,0);
});

test('equal empty event arrays are omitted but nonempty and removed events never persist',()=>{
  const sender=new SnapshotSender(),receiver=new SnapshotReceiver();
  const frames=[
    snap(1,[],{projectileEnds:[]}),snap(2,[],{projectileEnds:[]}),
    snap(3,[],{effects:[{id:1}],projectileEnds:[{id:'proj_1'}]}),
    snap(4,[],{effects:[{id:1}],projectileEnds:[{id:'proj_1'}]}),
    snap(5,[],{projectileEnds:[]}),snap(6,[]),
  ];
  for(const frame of frames){
    const pending=sender.prepare(frame);
    if(frame.tick===2){assert.equal('effects' in pending.packet[4][0][0],false);assert.equal('projectileEnds' in pending.packet[4][0][0],false);}
    if(frame.tick===4){assert.deepEqual(pending.packet[4][0][0].effects,[{id:1}]);}
    assert.deepEqual(receiver.receive(JSON.parse(JSON.stringify(pending.packet))),frame);
    pending.commit();
  }
});
