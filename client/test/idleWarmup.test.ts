import test from 'node:test';
import assert from 'node:assert/strict';
import {IdleWarmup} from '../src/idleWarmup.ts';

test('warmup schedules one job per idle callback and replaces obsolete map work',()=>{
  const old=globalThis.requestIdleCallback;const callbacks:(()=>void)[]=[];const calls:string[]=[];
  globalThis.requestIdleCallback=((f:()=>void)=>{callbacks.push(f);return callbacks.length;}) as typeof requestIdleCallback;
  try{
    const q=new IdleWarmup();q.replace([()=>calls.push('old-a'),()=>calls.push('old-b')]);
    assert.deepEqual(calls,[]);assert.equal(callbacks.length,1);
    callbacks.shift()!();assert.deepEqual(calls,['old-a']);assert.equal(callbacks.length,1);
    q.replace([()=>calls.push('new-a'),()=>calls.push('new-b')]);assert.equal(callbacks.length,1);
    callbacks.shift()!();assert.deepEqual(calls,['old-a','new-a']);
    callbacks.shift()!();assert.deepEqual(calls,['old-a','new-a','new-b']);assert.equal(callbacks.length,0);
  }finally{globalThis.requestIdleCallback=old;}
});
