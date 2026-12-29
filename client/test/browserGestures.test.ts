import {test} from 'node:test';
import assert from 'node:assert/strict';
import {blockGamePageMenus,blockGamePageZoom} from '../src/browserGestures.ts';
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

test('native context menus and drag previews are suppressed without consuming gameplay clicks or inputs',()=>{
 const target=new EventTarget(),dispose=blockGamePageMenus(target);
 for(const type of ['contextmenu','dragstart'])assert.equal(target.dispatchEvent(input(type)),false);
 for(const type of ['pointerdown','pointerup','click','keydown','input','wheel'])assert.equal(target.dispatchEvent(input(type)),true);
 dispose();assert.equal(target.dispatchEvent(input('contextmenu')),true);assert.equal(target.dispatchEvent(input('dragstart')),true);
});
