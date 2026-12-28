import {test} from 'node:test';
import assert from 'node:assert/strict';
import {PantheonQInput} from '../src/pantheonQInput.ts';

test('Pantheon Q quick tap can release even before any charging snapshot',()=>{
  const q=new PantheonQInput();
  assert.equal(q.start(),true);
  q.observe(false,true); // stale pre-cast packet must not discard the key press
  assert.equal(q.holding,true);
  assert.equal(q.release(),true);
  assert.equal(q.holding,false);
  q.observe(true,true); // late server acknowledgement cannot revive released input
  assert.equal(q.holding,false);
  assert.equal(q.release(),false);
});
test('Pantheon Q held input survives repeated active snapshots but clears on interruption or auto-release',()=>{
  const q=new PantheonQInput();
  assert.equal(q.start(),true);assert.equal(q.start(),false);
  q.observe(true,true);q.observe(true,true);
  assert.equal(q.holding,true);
  q.observe(false,true);
  assert.equal(q.holding,false);assert.equal(q.release(),false);
  assert.equal(q.start(),true);q.observe(true,true);
  assert.equal(q.release(),true);assert.equal(q.release(),false);
});
test('Pantheon Q death, champion change, disconnect/blur cannot leave a hanging local hold',()=>{
  const q=new PantheonQInput();
  assert.ok(q.start());q.observe(false,false);
  assert.equal(q.holding,false);
  assert.ok(q.start());q.observe(true,true);
  assert.ok(q.release()); // blur releases an active or pending charge exactly once
  assert.equal(q.release(),false);
  assert.ok(q.start());q.reset();
  assert.equal(q.holding,false);
});
