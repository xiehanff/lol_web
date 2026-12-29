import type {SkillKey} from './protocol';

type ShortcutEvent=Pick<KeyboardEvent,'key'|'code'|'ctrlKey'|'metaKey'|'altKey'|'shiftKey'>;
const SKILLS:Record<string,SkillKey>={q:'Q',w:'W',e:'E',r:'R'};
export function skillForKey(event:Pick<KeyboardEvent,'key'|'code'>):SkillKey|undefined{
  const letter=event.code?.startsWith('Key')?event.code.slice(3).toLowerCase():event.key.toLowerCase();
  return SKILLS[letter];
}
export function upgradeShortcut(event:ShortcutEvent):SkillKey|undefined{
  return event.ctrlKey&&!event.metaKey&&!event.altKey&&!event.shiftKey?skillForKey(event):undefined;
}
export function upgradeShortcutLabel():string{return 'Ctrl + Q/W/E/R';}
