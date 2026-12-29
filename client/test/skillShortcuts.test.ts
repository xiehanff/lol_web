import {test} from 'node:test';
import assert from 'node:assert/strict';
import {upgradeShortcut,skillForKey,upgradeShortcutLabel} from '../src/skillShortcuts.ts';
const event=(skill:string,mods:Partial<KeyboardEvent>={})=>({key:skill.toLowerCase(),code:'Key'+skill,ctrlKey:false,metaKey:false,altKey:false,shiftKey:false,...mods});
test('all platforms use only Ctrl+Q/W/E/R to upgrade',()=>{
 for(const skill of ['Q','W','E','R']){
  assert.equal(upgradeShortcut(event(skill,{ctrlKey:true})),skill);
  for(const mods of [{metaKey:true},{altKey:true,key:'∑'},{ctrlKey:true,shiftKey:true},{ctrlKey:true,altKey:true},{ctrlKey:true,metaKey:true},{}]){
   assert.equal(upgradeShortcut(event(skill,mods)),undefined);
  }
  assert.equal(skillForKey(event(skill)),skill);
 }
 assert.equal(upgradeShortcutLabel(),'Ctrl + Q/W/E/R');
});
