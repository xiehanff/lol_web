import {test} from 'node:test';
import assert from 'node:assert/strict';
import {remainingSkillFraction,skillDurationBorder} from '../src/skillDurationIndicator.ts';

test('timed state uses the authoritative denominator even after joining mid-effect',()=>{
 const state={active:true,activeTimer:2,activeDuration:4};
 assert.equal(remainingSkillFraction(state),.5);
 assert.match(skillDurationBorder(remainingSkillFraction(state)),/stroke-dashoffset:50\.000/);
 assert.equal(remainingSkillFraction({...state,activeTimer:1}),.25);
 assert.equal(remainingSkillFraction({...state,activeTimer:3}),.75); // refresh/extension
 assert.equal(remainingSkillFraction({...state,activeTimer:5}),1);
});
test('no border for inactive, permanent, expired, dead or invalid state',()=>{
 for(const state of [{active:false,activeTimer:2,activeDuration:4},{active:true},{active:true,activeTimer:0,activeDuration:4},{active:true,activeTimer:1,activeDuration:0},{active:true,activeTimer:NaN,activeDuration:4}]){
  assert.equal(skillDurationBorder(remainingSkillFraction(state)),'');
 }
 assert.equal(remainingSkillFraction({active:true,activeTimer:2,activeDuration:4},false),undefined);
});
