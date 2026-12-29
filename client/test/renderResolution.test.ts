import test from 'node:test';
import assert from 'node:assert/strict';
import {battleCameraZoom,renderDensity,cameraScroll,MAX_RENDER_PIXELS} from '../src/renderResolution.ts';

test('render density respects buffer budget while preserving logical viewport',()=>{
  for(const [w,h] of [[1280,720],[1920,1080],[2560,1440],[3840,2160],[7680,4320]]){
    const density=renderDensity(w,h);
    assert.ok(Math.round(w*density)*Math.round(h*density)<=MAX_RENDER_PIXELS);
  }
  assert.equal(renderDensity(1280,720,2),2);
  assert.equal(renderDensity(1512,982,2),2);
  assert.equal(renderDensity(3840,2160,1),1);
  assert.ok(renderDensity(7680,4320,1)<1);
});
test('physical camera zoom keeps pointer and visible world coordinates identical',()=>{
  const origin=500,logicalWidth=1280,zoom=.86;
  for(const density of [.5,.625,.75,1,1.25,1.5,2]){
    const center=logicalWidth*density/2;
    const scroll=cameraScroll(origin,logicalWidth,zoom,density);
    for(const logicalX of [0,300,640,1280]){
      const world=scroll+center+(logicalX*density-center)/(zoom*density);
      assert.ok(Math.abs(world-(origin+logicalX/zoom))<1e-9);
    }
  }
});

test('closer camera preserves native pixel resolution and comparable world span at 1080p and 4K',()=>{
  assert.ok(battleCameraZoom(1280)>.86);
  assert.equal(renderDensity(3840,2160,1),1);
  assert.ok(Math.abs(3840/battleCameraZoom(3840)-1800)<1e-9);
  assert.ok(1920/battleCameraZoom(1920)<=1800);
  assert.ok(battleCameraZoom(3840)>battleCameraZoom(1920));
});