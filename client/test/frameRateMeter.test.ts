import {test} from 'node:test';
import assert from 'node:assert/strict';
import {FrameRateMeter} from '../src/frameRateMeter.ts';

test('FPS uses actual elapsed completed-frame timestamps',()=>{
  for(const expected of [30,60,120]){
    const meter=new FrameRateMeter();let fps: number|undefined;
    for(let i=0;i<=expected;i++)fps=meter.observe(i*1000/expected)??fps;
    assert.equal(fps,expected);
  }
});
test('slow frames lower measured FPS; hiding/resuming resets the window',()=>{
  const meter=new FrameRateMeter();
  meter.observe(0);
  for(let i=1;i<=9;i++)assert.equal(meter.observe(i*20),undefined);
  assert.equal(meter.observe(500),20);
  assert.equal(meter.observe(10000,true),undefined);
  assert.equal(meter.observe(20000),undefined);
  assert.equal(meter.observe(20500),2);
  meter.reset();
  assert.equal(meter.observe(100000),undefined);
});
