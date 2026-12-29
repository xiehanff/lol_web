import {test} from 'node:test';
import assert from 'node:assert/strict';
import {upgradeShortcut,upgradeKeyForSkill,upgradeSkillForKey,skillForKey,physicalLetter,summonerSlotForKey,upgradeShortcutLabel} from '../src/skillShortcuts.ts';
const event=(key:string,code:string,mods:Partial<KeyboardEvent>={})=>({key,code,ctrlKey:false,metaKey:false,altKey:false,shiftKey:false,...mods});
test('1–4 and Ctrl+1–4 upgrade Q/W/E/R; unrelated modifiers never upgrade',()=>{
 for(const [i,skill] of ['Q','W','E','R'].entries()){
  const digit=String(i+1),top=event(digit,'Digit'+digit),pad=event(digit,'Numpad'+digit),letter=event(skill.toLowerCase(),'Key'+skill);
  assert.equal(upgradeKeyForSkill(skill as import('../src/protocol').SkillKey),digit);
  assert.equal(upgradeShortcut(top),skill);assert.equal(upgradeShortcut(pad),skill);
  assert.equal(upgradeShortcut({...top,ctrlKey:true}),skill);assert.equal(upgradeShortcut({...pad,ctrlKey:true}),skill);
  assert.equal(upgradeSkillForKey({...top,shiftKey:true}),skill); // keyup still clears tracked input
  assert.equal(skillForKey(letter),skill);
  assert.equal(upgradeShortcut(letter),undefined);
  for(const mods of [{ctrlKey:true},{altKey:true},{metaKey:true},{shiftKey:true}]){
   assert.equal(upgradeShortcut({...letter,...mods}),undefined);
   assert.equal(upgradeShortcut({...top,...mods}),'ctrlKey' in mods?skill:undefined);
  }
 }
 assert.equal(upgradeShortcutLabel(),'1/2/3/4 或 Ctrl+1/2/3/4（对应 Q/W/E/R）');
});

test('numpad navigation and modifier combinations do not trigger upgrades',()=>{
 assert.equal(upgradeShortcut(event('End','Numpad1',{ctrlKey:true})),undefined);
 assert.equal(upgradeShortcut(event('1','Digit1',{ctrlKey:true,shiftKey:true})),undefined);
 assert.equal(upgradeShortcut(event('1','Digit1',{ctrlKey:true,altKey:true})),undefined);
});

test('AZERTY physical key codes drive Q/attack-move/summoners consistently (M6)',()=>{
 assert.equal(physicalLetter(event('a','KeyQ')),'q');
 assert.equal(skillForKey(event('a','KeyQ')),'Q');
 assert.equal(physicalLetter(event('q','KeyA')),'a');
 assert.equal(skillForKey(event('q','KeyA')),undefined);
 assert.equal(summonerSlotForKey(event('é','KeyD')),'D');
 assert.equal(summonerSlotForKey(event('"','KeyF')),'F');
});
