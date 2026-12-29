import {test} from 'node:test';
import assert from 'node:assert/strict';
import {upgradeShortcut,upgradeKeyForSkill,upgradeSkillForKey,skillForKey,upgradeShortcutLabel} from '../src/skillShortcuts.ts';
const event=(key:string,code:string,mods:Partial<KeyboardEvent>={})=>({key,code,ctrlKey:false,metaKey:false,altKey:false,shiftKey:false,...mods});
test('unmodified 1–4 upgrade Q/W/E/R; browser-reserved modifiers never upgrade',()=>{
 for(const [i,skill] of ['Q','W','E','R'].entries()){
  const digit=String(i+1),top=event(digit,'Digit'+digit),pad=event(digit,'Numpad'+digit),letter=event(skill.toLowerCase(),'Key'+skill);
  assert.equal(upgradeKeyForSkill(skill as import('../src/protocol').SkillKey),digit);
  assert.equal(upgradeShortcut(top),skill);assert.equal(upgradeShortcut(pad),skill);
  assert.equal(upgradeSkillForKey({...top,shiftKey:true}),skill); // keyup still clears tracked input
  assert.equal(skillForKey(letter),skill);
  assert.equal(upgradeShortcut(letter),undefined);
  for(const mods of [{ctrlKey:true},{altKey:true},{metaKey:true},{shiftKey:true}]){
   assert.equal(upgradeShortcut({...letter,...mods}),undefined);
   assert.equal(upgradeShortcut({...top,...mods}),undefined);
  }
 }
 assert.equal(upgradeShortcutLabel(),'1/2/3/4（对应 Q/W/E/R）');
});
