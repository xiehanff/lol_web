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

test('lobby warmup runs bounded batches with a shorter fallback deadline',()=>{
  const old=globalThis.requestIdleCallback;const callbacks:(()=>void)[]=[];const calls:number[]=[];const deadlines:number[]=[];
  globalThis.requestIdleCallback=((f:()=>void,opts:{timeout:number})=>{callbacks.push(f);deadlines.push(opts.timeout);return callbacks.length;}) as typeof requestIdleCallback;
  try{
    const q=new IdleWarmup(4,50);q.replace(Array.from({length:9},(_,i)=>()=>calls.push(i)));
    callbacks.shift()!();assert.deepEqual(calls,[0,1,2,3]);assert.equal(callbacks.length,1);
    callbacks.shift()!();assert.deepEqual(calls,[0,1,2,3,4,5,6,7]);
    callbacks.shift()!();assert.equal(calls.length,9);assert.equal(callbacks.length,0);
    assert.deepEqual(deadlines,[50,50,50]);
  }finally{globalThis.requestIdleCallback=old;}
});

test('blocking preparation drains immediately even if every idle callback is throttled',()=>{
 const saved=globalThis.requestIdleCallback;const callbacks:(()=>void)[]=[];const work:number[]=[];
 globalThis.requestIdleCallback=((cb:()=>void)=>{callbacks.push(cb);return callbacks.length;}) as typeof requestIdleCallback;
 try{
  const queue=new IdleWarmup();
  queue.replace(Array.from({length:33},(_,i)=>()=>work.push(i)));
  assert.equal(callbacks.length,1);assert.equal(work.length,0);
  queue.drain();assert.deepEqual(work,Array.from({length:33},(_,i)=>i));
  callbacks.shift()!();assert.equal(work.length,33);assert.equal(callbacks.length,0);
 }finally{globalThis.requestIdleCallback=saved;}
});
