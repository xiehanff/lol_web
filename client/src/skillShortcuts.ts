import type {SkillKey} from './protocol';

type ShortcutEvent=Pick<KeyboardEvent,'key'|'code'|'ctrlKey'|'metaKey'|'altKey'|'shiftKey'>;
const SKILLS:Record<string,SkillKey>={q:'Q',w:'W',e:'E',r:'R'};
const UPGRADES:Record<string,SkillKey>={'1':'Q','2':'W','3':'E','4':'R'};
export function skillForKey(event:Pick<KeyboardEvent,'key'|'code'>):SkillKey|undefined{
  const letter=event.code?.startsWith('Key')?event.code.slice(3).toLowerCase():event.key.toLowerCase();
  return SKILLS[letter];
}
export function upgradeSkillForKey(event:Pick<KeyboardEvent,'key'|'code'>):SkillKey|undefined{
  const digit=event.code?.startsWith('Digit')?event.code.slice(5):event.key;
  return UPGRADES[digit];
}
export function upgradeShortcut(event:ShortcutEvent):SkillKey|undefined{
  return !event.ctrlKey&&!event.metaKey&&!event.altKey&&!event.shiftKey?upgradeSkillForKey(event):undefined;
}
export function upgradeKeyForSkill(skill:SkillKey):string{return Object.keys(UPGRADES).find(key=>UPGRADES[key]===skill)??'';}
export function upgradeShortcutLabel():string{return '1/2/3/4（对应 Q/W/E/R）';}
