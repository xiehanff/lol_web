import {test} from 'node:test';
import assert from 'node:assert/strict';
import {annieCharge} from '../src/statusIndicators.ts';
import type {SnapshotPlayer} from '../src/protocol.ts';

test('Annie visible charge derives only from authoritative stacks and alive state',()=>{
 const p=(n:number,alive=true)=>({alive,skills:{passiveStacks:n,passiveMaxStacks:4}} as SnapshotPlayer);
 assert.deepEqual(annieCharge(p(0)),{max:4,current:0,ready:false});
 assert.deepEqual(annieCharge(p(3)),{max:4,current:3,ready:false});
 assert.deepEqual(annieCharge(p(4)),{max:4,current:4,ready:true});
 assert.deepEqual(annieCharge(p(4,false)),{max:4,current:4,ready:false});
});
import {statusChips} from '../src/statusIndicators.ts';
test('common status strip displays simultaneous status types, shield amount and duration',()=>{
 const html=statusChips([{kind:'silence',remaining:1.5},{kind:'slow',remaining:2},{kind:'stun',remaining:.8},{kind:'blind',remaining:1},{kind:'knockup',remaining:.5},{kind:'haste'},{kind:'shield',amount:30,remaining:2},{kind:'magicShield',amount:75,remaining:2.5}]);
 for(const status of ['silence','slow','stun','blind','knockup','haste','shield','magicShield'])assert.ok(html.includes('data-status="'+status+'"'));
 assert.ok(html.includes('魔法盾 75 2.5s'));
 assert.equal(statusChips([]),'');
});
