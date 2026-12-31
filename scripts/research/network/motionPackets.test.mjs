import {test} from 'node:test';
import assert from 'node:assert/strict';
import {encode,decode} from '@msgpack/msgpack';
import {MotionSender,MotionReceiver} from './motionPackets.mjs';

const p=(id,x,alive=true)=>({id,x,y:10,z:0,facing:1,alive});
const view=(tick,players)=>({type:'snapshot',tick,players});
const sample=(sender,tick,players,markers={},epoch=1)=>
  sender.observe(epoch,view(tick,players),Object.fromEntries(players.map(p=>[p.id,markers[p.id]??0])));
const x=(r,id)=>r.rows.get(id)?.position[0];
const id='p_1';

test('loss and reordering never rewind position; no dependency on a dropped packet',()=>{
  const s=new MotionSender(),r=new MotionReceiver();
  assert.equal(r.applyAuthority(sample(s,1,[p(id,1)]).packet),true);
  const lost=sample(s,2,[p(id,2)]).packet;
  const third=sample(s,3,[p(id,3)]);
  assert.equal(third.fence,false);
  assert.equal(r.receive(decode(encode(third.packet))),1);
  assert.equal(r.receive(lost),0);
  assert.equal(x(r,id),3);
});
test('hidden and reappearing between sparse authority snapshots must fence every generation',()=>{
  const s=new MotionSender(),r=new MotionReceiver();
  const first=sample(s,1,[p(id,1)]);
  r.applyAuthority(first.packet);
  const old=sample(s,2,[p(id,2)]);
  const hidden=sample(s,3,[]),again=sample(s,4,[p(id,40)]);
  const newer=sample(s,5,[p(id,41)]);
  assert.equal(hidden.fence,true);assert.equal(again.fence,true);
  assert.notEqual(old.packet[2][0][1],again.packet[2][0][1]);
  // Both fences are still in-flight on WS. UDP cannot reveal a reappearance.
  assert.equal(r.receive(newer.packet),0);assert.equal(x(r,id),1);
  r.applyAuthority(hidden.packet);assert.equal(x(r,id),undefined);
  assert.equal(r.receive(old.packet),0);
  assert.equal(r.receive(newer.packet),0);
  r.applyAuthority(again.packet);assert.equal(x(r,id),40);
  assert.equal(r.receive(newer.packet),1);assert.equal(x(r,id),41);
  assert.equal(r.receive(old.packet),0);assert.equal(x(r,id),41);
});
test('death/respawn, hidden entity reappearing with same ID and room reset do not share generation',()=>{
  const s=new MotionSender(),r=new MotionReceiver();
  const first=sample(s,9,[p(id,9)]);r.applyAuthority(first.packet);
  const old=sample(s,10,[p(id,10)]);
  const dead=sample(s,11,[p(id,10,false)]);assert.equal(dead.fence,true);
  r.applyAuthority(dead.packet);assert.equal(r.receive(old.packet),0);
  const live=sample(s,12,[p(id,12)]);assert.equal(live.fence,true);
  r.applyAuthority(live.packet);assert.notEqual(live.packet[2][0][1],old.packet[2][0][1]);
  assert.equal(r.receive(old.packet),0);
  const nextRoom=sample(s,1,[p(id,1)],{},2);
  r.applyAuthority(nextRoom.packet);
  assert.equal(r.receive(live.packet),0);
  assert.equal(r.receive(sample(s,2,[p(id,2)],{},2).packet),1);
  assert.equal(r.applyAuthority(first.packet),false);assert.equal(x(r,id),2);
});
test('explicit authority discontinuity fences even a 1 pixel blink without inferred distance',()=>{
  const s=new MotionSender(),r=new MotionReceiver();
  r.applyAuthority(sample(s,1,[p(id,10)]).packet);
  const old=sample(s,2,[p(id,11)]);
  const blink=sample(s,3,[p(id,12)],{[id]:1});
  const future=sample(s,4,[p(id,13)],{[id]:1});
  assert.equal(blink.fence,true);assert.equal(future.fence,false);
  assert.equal(r.receive(future.packet),0);assert.equal(x(r,id),10);
  r.applyAuthority(blink.packet);assert.equal(x(r,id),12);
  // Even forged higher tick with an old generation cannot move the actor.
  assert.equal(r.receive([1,99,old.packet[2]]),0);
  assert.equal(r.receive(future.packet),1);assert.equal(x(r,id),13);
  assert.equal(r.applyAuthority(blink.packet),false);assert.equal(x(r,id),13);
});
test('same-generation authority cannot rewind fresher motion; other entities independent',()=>{
  const s=new MotionSender(),r=new MotionReceiver();
  r.applyAuthority(sample(s,1,[p(id,1),p('p_2',10)]).packet);
  const tick2=sample(s,2,[p(id,2),p('p_2',11)]);
  assert.equal(r.receive(sample(s,3,[p(id,3),p('p_2',12)]).packet),2);
  r.applyAuthority(tick2.packet);assert.equal(x(r,id),3);assert.equal(x(r,'p_2'),12);
  const blink=sample(s,4,[p(id,4),p('p_2',13)],{[id]:1});
  const newest=sample(s,5,[p(id,5),p('p_2',14)],{[id]:1});
  assert.equal(r.receive(newest.packet),1);assert.equal(x(r,id),3);assert.equal(x(r,'p_2'),14);
  r.applyAuthority(blink.packet);assert.equal(x(r,id),4);assert.equal(x(r,'p_2'),14);
  assert.equal(r.receive(newest.packet),1);assert.equal(x(r,id),5);
});
test('missing authority tick conservatively fences all peers and independent viewers cannot share roster',()=>{
  const a=new MotionSender(),b=new MotionSender(),r=new MotionReceiver();
  r.applyAuthority(sample(a,1,[p(id,1)]).packet);
  sample(b,1,[p('p_2',1)]);
  const next=sample(a,3,[p(id,3)]);
  assert.equal(next.fence,true);assert.equal(r.receive(next.packet),0);
  r.applyAuthority(next.packet);assert.equal(x(r,id),3);
  assert.throws(()=>a.observe(1,view(4,[p(id,4)]),{}),/missing authority discontinuity marker/);
});
test('malformed wire scopes and rows fail closed',()=>{
  const s=new MotionSender(),r=new MotionReceiver();
  const initial=sample(s,1,[p(id,1)]);
  r.applyAuthority(initial.packet);
  for(const malformed of [null,{},[],[1,2,{}],[1,NaN,[]],[1,2,[null,[],[id,1,2,3]]]]){
    assert.equal(r.receive(malformed),0);
  }
  assert.equal(r.applyAuthority([1,2,[[id,1,NaN,0,0,0]]]),false);
  assert.equal(x(r,id),1);
});

test('reliable generation cannot regress or reattach a removed ID with its old generation',()=>{
 const r=new MotionReceiver();
 assert.equal(r.applyAuthority([1,1,[['p_1',2,10,10,0,1]]]),true);
 assert.equal(r.applyAuthority([1,2,[['p_1',1,9,10,0,1]]]),false);
 assert.equal(r.rows.get('p_1').position[0],10);
 assert.equal(r.applyAuthority([1,3,[]]),true);
 assert.equal(r.applyAuthority([1,4,[['p_1',2,99,10,0,1]]]),false);
 assert.equal(r.rows.has('p_1'),false);
 assert.equal(r.applyAuthority([1,5,[['p_1',3,20,10,0,1]]]),true);
 assert.equal(r.rows.get('p_1').position[0],20);
});
