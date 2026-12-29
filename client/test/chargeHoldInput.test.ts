import {test} from 'node:test';
import assert from 'node:assert/strict';
import {ChargeHoldInput} from '../src/chargeHoldInput.ts';

test('Charge Q quick tap can release even before any charging snapshot',()=>{
  const q=new ChargeHoldInput();
  assert.equal(q.start(),true);
  q.observe(false,true); // stale pre-cast packet must not discard the key press
  assert.equal(q.holding,true);
  assert.equal(q.release(),true);
  assert.equal(q.holding,false);
  q.observe(true,true); // late server acknowledgement cannot revive released input
  assert.equal(q.holding,false);
  assert.equal(q.release(),false);
});
test('Charge Q held input survives repeated active snapshots but clears on interruption or auto-release',()=>{
  const q=new ChargeHoldInput();
  assert.equal(q.start(),true);assert.equal(q.start(),false);
  q.observe(true,true);q.observe(true,true);
  assert.equal(q.holding,true);
  q.observe(false,true);
  assert.equal(q.holding,false);assert.equal(q.release(),false);
  assert.equal(q.start(),true);q.observe(true,true);
  assert.equal(q.release(),true);assert.equal(q.release(),false);
});
test('Charge Q death, champion change, disconnect/blur cannot leave a hanging local hold',()=>{
  const q=new ChargeHoldInput();
  assert.ok(q.start());q.observe(false,false);
  assert.equal(q.holding,false);
  assert.ok(q.start());q.observe(true,true);
  assert.ok(q.release()); // blur releases an active or pending charge exactly once
  assert.equal(q.release(),false);
  assert.ok(q.start());q.reset();
  assert.equal(q.holding,false);
});

test('mouse and keyboard charge ownership cannot be inferred from an old active snapshot',()=>{
 const q=new ChargeHoldInput();
 q.start();q.sent(1);q.observe(true,true,1);
 assert.equal(q.release('pointer'),false);
 assert.equal(q.release('keyboard'),true);
 q.observe(true,true,1);
 assert.equal(q.source,null);assert.equal(q.release('pointer'),false);
 q.start('pointer');q.sent(3);q.observe(false,true,2);
 assert.equal(q.release('pointer'),true);
 q.observe(true,true,3);assert.equal(q.source,null);
});
test('a rejected start clears only when its ack arrives; mouse charge may transfer to keyboard',()=>{
 const q=new ChargeHoldInput();
 q.start('pointer');q.sent(3);q.observe(false,true,2);assert.equal(q.source,'pointer');
 q.observe(false,true,3);assert.equal(q.source,null);
 q.start('pointer');q.sent(4);q.takeKeyboard();
 q.observe(true,true,4);assert.equal(q.source,'keyboard');
 assert.equal(q.release('pointer'),false);assert.equal(q.release('keyboard'),true);
});
