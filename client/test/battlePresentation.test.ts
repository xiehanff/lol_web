import assert from 'node:assert/strict';
import test from 'node:test';
import {battleCanvasSize,BattleResizeQueue,battlePresentationOptions} from '../src/battlePresentation';

test('visible canvas clears only inside normal compositor path on either renderer',()=>{
  assert.deepEqual(battlePresentationOptions,{desynchronized:false,preserveDrawingBuffer:false,clearBeforeRender:true});
  assert.deepEqual(battleCanvasSize(1920,1080,1),{width:1920,height:1080,density:1});
  assert.deepEqual(battleCanvasSize(1920,1080,2),{width:3840,height:2160,density:2});
});
test('resize bursts coalesce; a repeated viewport size cannot clear the backing buffer',()=>{
  const state=new BattleResizeQueue({width:1920,height:1080,density:1});
  const effects:unknown[][]=[];
  const apply=(...args:unknown[])=>effects.push(args);
  const initial=()=>battleCanvasSize(1920,1080,1);
  for(let i=0;i<20;i++)state.request();
  state.flush(initial,apply);
  assert.deepEqual(effects,[]);
  assert.deepEqual(state.stats,{requests:20,applied:0,unchanged:1});
  for(let i=0;i<20;i++)state.request();
  state.flush(()=>battleCanvasSize(1600,900,1),apply);
  state.flush(initial,apply);
  assert.deepEqual(effects,[[{width:1600,height:900,density:1},true,false]]);
  state.request();state.flush(()=>battleCanvasSize(800,450,2),apply);
  assert.deepEqual(effects[1],[{width:1600,height:900,density:2},false,true]);
});
