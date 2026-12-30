import type {SkillKey,SnapshotPlayer} from './protocol';

/** HUD clicks have no world cursor. A positional/targeted skill therefore
 * arms the same confirmation path as Shift+skill; self casts and fixed recasts
 * retain their instant behaviour. Keyboard quick casts are unchanged. */
export function heroSkillClickMode(me:SnapshotPlayer,skill:SkillKey):'aim'|'instant'|'ignore'{
  const state=me.skills[skill];
  if(!me.alive||state.rank<=0)return 'ignore';
  if(state.markedCast||me.championId==='lux'&&skill==='E'&&state.active)return 'instant';
  const kind=state.geometry?.kind;
  return kind&&kind!=='area'&&kind!=='empower'?'aim':'instant';
}
