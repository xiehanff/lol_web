import {test} from 'node:test';
import assert from 'node:assert/strict';
import {blockGamePageZoom} from '../src/browserGestures.ts';
const input=(type:string,mods:Record<string,boolean>={})=>Object.assign(new Event(type,{cancelable:true}),mods);
test('trackpad zoom events are canceled while ordinary lobby scrolling remains available and listener cleanup works',()=>{
 const target=new EventTarget(),dispose=blockGamePageZoom(target);
 assert.equal(target.dispatchEvent(input('wheel',{ctrlKey:true})),false);
 assert.equal(target.dispatchEvent(input('wheel',{metaKey:true})),false);
 assert.equal(target.dispatchEvent(input('wheel')),true);
 for(const type of ['gesturestart','gesturechange','gestureend'])assert.equal(target.dispatchEvent(input(type)),false);
 dispose();
 assert.equal(target.dispatchEvent(input('wheel',{ctrlKey:true})),true);
 assert.equal(target.dispatchEvent(input('gesturechange')),true);
});
