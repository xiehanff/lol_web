// Explicit schema version and stable dictionary. Unknown names safely fall
// back to strings. An incompatible decoder must request a supported keyframe.
export const DICTIONARY_VERSION=2;
const names=('players scoreboard minions structures projectiles zones relics x y z facing anim animTimer hp maxHp shield magicShield mp maxMp level xp xpToNext skillPoints kills deaths assists turretKills turretAssists growthPoints cs cannonCs damageDealt alive respawnIn stats skills ccType ccRemaining statuses attackProgress attackPhase attackEmpowered castSkill dashKind dashAngle dashProgress vayneRRemaining vayneQEmpowered malphiteWActive malphiteShieldActive viPassiveShieldActive viECharges viEEmpowered viWAsBuff armorShredded slowed asSlowed hasted viQCharge vayneWStacks viWStacks vayneWStacksBy viWStacksBy inBush invisible unstoppable untargetable deathVisual summonerSpells heroMark heroMarks braumStacks braumMaxStacks lastHit targetId available healingActive healTimer summonRemaining launch vx vy time inputAck prediction matchState winner blueKills redKills rematchVotes playersNeeded effects projectileEnds training Q W E R D F cd maxCd active activeTimer activeDuration remaining amount rank manaCost geometry canLevelUp markedCast charges maxCharges passiveCd passiveMaxCd passiveTimer passiveStacks passiveMaxStacks').split(' ');
if(new Set(names).size!==names.length)throw Error('duplicate dictionary field');
const numbers=new Map(names.map((name,i)=>[name,i]));
const token=k=>numbers.get(k)??k;
function name(k){const n=typeof k==='number'?names[k]:k;if(typeof n!=='string')throw Error('unknown dictionary field');return n;}
function flat(set){
  const out=[];for(const k of Object.keys(set))out.push(token(k),set[k]);return out;
}
function fromFlat(list){
  if(list.length%2)throw Error('invalid fields');
  const entries=[];for(let i=0;i<list.length;i+=2)entries.push([name(list[i]),list[i+1]]);
  return Object.fromEntries(entries);
}
// Formal entity prefixes (including ability projectiles and summons).
const idPrefixes=['p_','m_','proj_','zone_','shot_','tibbers_'];
const idRE=/^(p_|m_|proj_|zone_|shot_|tibbers_)([1-9]\d*)$/;
function packId(id){
  if(typeof id!=='string')return [id];
  const m=idRE.exec(id);if(!m)return id;
  const n=Number(m[2]);if(n>0xfffffff)return id;
  return -(n*8+idPrefixes.indexOf(m[1]));
}
function unpackId(id){
  if(Array.isArray(id))return id[0];
  if(typeof id!=='number'||id>=0)return id;
  const n=-id,prefix=idPrefixes[n%8];if(!prefix)throw Error('unknown entity prefix');
  return prefix+Math.floor(n/8);
}
function packPatch([set,unset,children]){
  const out=[flat(set),unset.map(token)];
  if(children)out.push(Object.entries(children).map(([k,[t,v]])=>[token(k),t,t==='O'?packPatch(v):v.map(([i,p])=>[i,packPatch(p)])]));
  return out;
}
function unpackPatch([set,unset,children]){
  const out=[fromFlat(set),unset.map(name)];
  if(children)out.push(Object.fromEntries(children.map(([k,t,v])=>[name(k),[t,t==='O'?unpackPatch(v):v.map(([i,p])=>[i,unpackPatch(p)])]])));
  return out;
}
function packRows([insert,update,remove,order]){
  return [insert,update.map(([id,...patch])=>[packId(id),packPatch(patch)]),remove.map(packId),order?.map(packId)??null];
}
function unpackRows([insert,update,remove,order]){
  return [insert,update.map(([id,patch])=>[unpackId(id),...unpackPatch(patch)]),remove.map(unpackId),order?.map(unpackId)??null];
}
export function compactPacket(packet){
  if(packet[0]==='K')return ['C',DICTIONARY_VERSION,...packet];
  const [kind,epoch,tick,base,[patch,arrays]]=packet;
  return ['C',DICTIONARY_VERSION,kind,epoch,tick,base,[packPatch(patch),Object.entries(arrays).map(([k,rows])=>[token(k),packRows(rows)])]];
}
export function expandPacket(packet){
  if(packet?.[0]!=='C'||packet[1]!==DICTIONARY_VERSION)throw Error('unsupported compact dictionary version');
  if(packet[2]==='K')return packet.slice(2);
  const [, ,kind,epoch,tick,base,[patch,arrays]]=packet;
  return [kind,epoch,tick,base,[unpackPatch(patch),Object.fromEntries(arrays.map(([k,rows])=>[name(k),unpackRows(rows)]))]];
}
