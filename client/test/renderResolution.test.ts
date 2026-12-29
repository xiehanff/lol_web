import test from 'node:test';
import assert from 'node:assert/strict';
import {renderDensity,cameraScroll} from '../src/renderResolution.ts';

test('render density respects buffer budget while preserving logical viewport',()=>{
  assert.equal(renderDensity(1920,1080),2);
  assert.equal(renderDensity(3840,2160),1);
  assert.ok(renderDensity(2560,1440)>=1);
});
test('physical camera zoom keeps pointer and visible world coordinates identical',()=>{
  const origin=500,logicalWidth=1280,zoom=.86;
  for(const density of [1,1.25,1.5,2]){
    const center=logicalWidth*density/2;
    const scroll=cameraScroll(origin,logicalWidth,zoom,density);
    for(const logicalX of [0,300,640,1280]){
      const world=scroll+center+(logicalX*density-center)/(zoom*density);
      assert.ok(Math.abs(world-(origin+logicalX/zoom))<1e-9);
    }
  }
});
