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

test('secondary and macOS control-click cancel only native default; ordinary clicks still propagate',()=>{
 const target=new EventTarget(),dispose=blockGamePageMenus(target);let down=0;target.addEventListener('mousedown',()=>down++);
 const mouse=(button:number,ctrlKey=false)=>Object.assign(new Event('mousedown',{cancelable:true}),{button,ctrlKey});
 assert.equal(target.dispatchEvent(mouse(2)),false);
 assert.equal(target.dispatchEvent(mouse(0,true)),false);
 assert.equal(target.dispatchEvent(mouse(0)),true);
 assert.equal(down,3);
 for(const type of ['auxclick','selectstart'])assert.equal(target.dispatchEvent(input(type)),false);
 const key=(key:string,shiftKey=false)=>Object.assign(new Event('keydown',{cancelable:true}),{key,shiftKey});
 assert.equal(target.dispatchEvent(key('F10',true)),false);
 assert.equal(target.dispatchEvent(key('ContextMenu')),false);
 assert.equal(target.dispatchEvent(key('q')),true);
 dispose();assert.equal(target.dispatchEvent(mouse(2)),true);
});

test('secondary game-canvas down reaches Phaser before contextmenu is blocked',()=>{
 const gameCanvas=Object.assign(new EventTarget(),{id:'game-canvas'}),dispose=blockGamePageMenus(gameCanvas);
 const down=Object.assign(new Event('mousedown',{cancelable:true}),{button:2,ctrlKey:false});
 assert.equal(gameCanvas.dispatchEvent(down),true);assert.equal(down.defaultPrevented,false);
 assert.equal(gameCanvas.dispatchEvent(new Event('contextmenu',{cancelable:true})),false);dispose();
});
