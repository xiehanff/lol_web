import test from 'node:test';
import assert from 'node:assert/strict';
import {rendererTextureLimit,textureUploadPlan,fitsTexture} from '../src/textureCapability';
test('actual WebGL capability does not downscale safe full atlas and Canvas has no GPU limit',()=>{
  const gl={MAX_TEXTURE_SIZE:3379,getParameter:(p:number)=>p===3379?4096:0};
  assert.equal(rendererTextureLimit({gl}),4096);
  assert.equal(rendererTextureLimit(undefined),Infinity);
  assert.equal(fitsTexture(4096,1024,4096),true);
  const crop={x:256,y:512,w:256,h:256};
  assert.deepEqual(textureUploadPlan(4096,1024,4096,crop),{key:'whole',width:4096,height:1024});
  assert.deepEqual(textureUploadPlan(8192,1024,Infinity,crop),{key:'whole',width:8192,height:1024});
});
test('oversized 2x atlas uploads just the requested source rectangle at original cell pixels',()=>{
  const crop={x:512,y:128,w:128,h:128};
  const a=textureUploadPlan(6144,1024,4096,crop);
  assert.deepEqual(a,{key:'512:128:128:128',rect:crop,width:128,height:128});
  assert.deepEqual(textureUploadPlan(6144,1024,4096,crop),a);
  assert.deepEqual(textureUploadPlan(6144,1024,4096),{key:'0:0:6144:1024',rect:{x:0,y:0,w:6144,h:1024},width:4096,height:682});
});
