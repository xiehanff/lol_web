import {test} from 'node:test';
import assert from 'node:assert/strict';
import {paintBattleSprite} from '../src/battleSprite.ts';
test('battle sprites draw authored native pixels directly into final world rect',()=>{
 const calls:unknown[][]=[],image={} as CanvasImageSource;
 const ctx={drawImage:(...args:unknown[])=>calls.push(args)} as unknown as CanvasRenderingContext2D;
 paintBattleSprite(ctx,{image,width:184,height:184,source:{x:768,y:512,size:256}},10,20,92,92);
 assert.deepEqual(calls,[[image,768,512,256,256,10,20,92,92]]);
});
test('cached recolored sprites preserve the same destination size',()=>{
 const calls:unknown[][]=[],image={} as CanvasImageSource;
 const ctx={drawImage:(...args:unknown[])=>calls.push(args)} as unknown as CanvasRenderingContext2D;
 paintBattleSprite(ctx,{image,width:256,height:256},10,20,92,92);
 assert.deepEqual(calls,[[image,10,20,92,92]]);
});
