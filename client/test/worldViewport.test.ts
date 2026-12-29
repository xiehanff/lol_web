import test from 'node:test';
import assert from 'node:assert/strict';
import {pointInView,rectInView,segmentInView} from '../src/worldViewport';
const view={left:100,right:300,top:100,bottom:300};
test('culling keeps partially visible actors and terrain',()=>{
  assert.equal(pointInView(view,90,150,20),true);
  assert.equal(pointInView(view,10,150,20),false);
  assert.equal(rectInView(view,50,50,60,60),true);
  assert.equal(rectInView(view,0,0,50,50),false);
});
test('long beams and turret traces crossing the viewport are retained',()=>{
  assert.equal(segmentInView(view,0,200,500,200),true);
  assert.equal(segmentInView(view,0,0,500,0,20),false);
  assert.equal(segmentInView(view,0,90,500,90,20),true);
});
