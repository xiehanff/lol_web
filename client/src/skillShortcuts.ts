import type {SkillKey,SummonerSlot} from './protocol';

type ShortcutEvent=Pick<KeyboardEvent,'key'|'code'|'ctrlKey'|'metaKey'|'altKey'|'shiftKey'>;
const SKILLS:Record<string,SkillKey>={q:'Q',w:'W',e:'E',r:'R'};
const SUMMONERS:Record<string,SummonerSlot>={d:'D',f:'F'};
const UPGRADES:Record<string,SkillKey>={'1':'Q','2':'W','3':'E','4':'R'};
export function physicalLetter(event:Pick<KeyboardEvent,'key'|'code'>):string{
  return event.code?.startsWith('Key')?event.code.slice(3).toLowerCase():event.key.toLowerCase();
}
export function skillForKey(event:Pick<KeyboardEvent,'key'|'code'>):SkillKey|undefined{
  return SKILLS[physicalLetter(event)];
}
export function summonerSlotForKey(event:Pick<KeyboardEvent,'key'|'code'>):SummonerSlot|undefined{
  return SUMMONERS[physicalLetter(event)];
}
export function upgradeSkillForKey(event:Pick<KeyboardEvent,'key'|'code'>):SkillKey|undefined{
  const digit=event.code?.startsWith('Digit')?event.code.slice(5):event.key;
  return UPGRADES[digit];
}
export function upgradeShortcut(event:ShortcutEvent):SkillKey|undefined{
  return !event.metaKey&&!event.altKey&&!event.shiftKey?upgradeSkillForKey(event):undefined;
}
export function upgradeKeyForSkill(skill:SkillKey):string{return Object.keys(UPGRADES).find(key=>UPGRADES[key]===skill)??'';}
export function upgradeShortcutLabel():string{return '1/2/3/4 或 Ctrl+1/2/3/4（对应 Q/W/E/R）';}
