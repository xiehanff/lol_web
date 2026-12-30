import {test} from 'node:test';
import assert from 'node:assert/strict';
import {minimapLayout} from '../src/minimapLayout.ts';
const map={worldW:7200,worldH:1160};
test('native and canvas share logical layout at desktop, 4K and narrow sizes',()=>{
  for(const [viewW,viewH] of [[1920,1080],[3840,2160],[800,600]]){
    const l=minimapLayout(map,viewW,viewH);
    assert.equal(l.x+l.w,viewW-14);assert.equal(l.y+l.h,viewH-14);
    assert.equal(l.w,Math.min(260,Math.max(180,Math.floor(viewW*.21))));
    assert.equal(l.h,Math.floor(l.w*map.worldH/map.worldW));
    assert.equal(l.sx*map.worldW,l.w);assert.equal(l.sy*map.worldH,l.h);
  }
});

test('viewport clips to actual map and drag clamps outside the hit box',async()=>{
  const {minimapViewport,minimapPoint}=await import('../src/minimapLayout.ts');
  const l=minimapLayout(map,800,600);
  assert.deepEqual(minimapViewport(l,-20,-80,8000,1500),{x:0,y:0,w:l.w,h:l.h});
  assert.equal(minimapPoint(l,l.x-5,l.y-5),null);
  assert.deepEqual(minimapPoint(l,l.x-100,l.y+l.h+300,true),{x:0,y:1});
  assert.deepEqual(minimapPoint(l,l.x+l.w,l.y),{x:1,y:0});
});
