import {test} from 'node:test';
import assert from 'node:assert/strict';
import {akaliPassiveHud} from '../src/akaliPassiveHud.ts';
import type {SnapshotPlayer} from '../src/protocol';

const p=(stacks:number,active=false,alive=true,championId:SnapshotPlayer['championId']='akali')=>({
  alive,championId,skills:{passiveStacks:stacks,passiveActive:active,passiveTimer:3.21,passiveBonusDamage:97,passiveBonusRange:55},
} as Pick<SnapshotPlayer,'alive'|'championId'|'skills'>);
test('Akali passive prompts clearly distinguish exit stage and actual buff values',()=>{
  const ring=akaliPassiveHud(p(1));assert.match(ring,/走出圆环/);assert.doesNotMatch(ring,/魔法伤害/);
  const armed=akaliPassiveHud(p(2,true));assert.match(armed,/强化普攻/);assert.match(armed,/射程 \+55/);assert.match(armed,/魔法伤害 \+97/);assert.match(armed,/3\.3s/);
});
test('Akali passive prompt disappears as soon as consumed or dead and never appears for other heroes',()=>{
  assert.equal(akaliPassiveHud(p(0)), '');assert.equal(akaliPassiveHud(p(2,true,false)), '');assert.equal(akaliPassiveHud(p(2,true,true,'lux')), '');
});
