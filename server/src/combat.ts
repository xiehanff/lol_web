import {respawnSeconds} from './respawnSchedule.js';
import {
  COMBAT_TUNING, XP_REWARDS, CANNON_FARM_MULTIPLIER,
  MALPHITE_P,
  VAYNE_W,
  VI_P,
  VI_W
} from './champions.js';
import {noteSkillHit} from './skillFollow.js';
import {interruptViQCharge} from './viCharge.js';
import {clearLifeCombatState,resetLifeHeroState,interruptOrdinaryDash} from './playerCombatLifecycle.js';
import {TRAINING_DUMMY_RESPAWN} from './training.js';
import { amplifiedSkillDamage } from './growthStats.js';
import {awardChampionTakedown,awardTurretDestroy,recordControlContribution} from './growthRewards.js';
import { heroKitFor,isUntargetable } from './heroKits.js';
import {applyAsSlow,applySlow} from './timedEffects.js';
import { computeStats,getStructureInvulnerable,hasControlShield,canShieldAbsorb,hasMalphiteShield } from './combatStats.js';
import type {
  CombatUnit,
  GameRoomContext,
  MinionEntity,
  PlayerEntity
} from './types.js';
export * from './combatStats.js';

export function applyDamage(
  room: GameRoomContext,
  attacker: CombatUnit | null,
  target: CombatUnit,
  rawAmount: number,
  dmgType: 'physical' | 'magic' | 'true',
  sourceTag: string,
  critical=false,onHealthDamage?:(amount:number)=>void,basicAttackHit=sourceTag==='aa',
  reflectionTarget:CombatUnit|null=attacker
): number {
  if (!target.alive || rawAmount <= 0 || room.matchState === 'ended'||(target.kind==='player'&&isUntargetable(target))) return 0;

  if (target.kind === 'structure' && getStructureInvulnerable(room, target)) {
    return 0;
  }

  if(attacker?.kind==='player')rawAmount=heroKitFor(attacker.championId)?.modifyOutgoingDamage?.(room,attacker,target,rawAmount,sourceTag,dmgType)??rawAmount;
  rawAmount=amplifiedSkillDamage(attacker,target,rawAmount,dmgType,sourceTag);
  if(dmgType!=='true'&&attacker?.kind==='player'&&attacker.exhaust&&attacker.exhaust.remaining>0)rawAmount*=1-attacker.exhaust.damageReduction;
  let finalDmg = rawAmount;
  if (dmgType === 'physical') {
    const armor =
      target.kind === 'player'
        ? target.stats.armor
        : target.kind === 'minion'
          ? target.armor * (target.armorShredRemaining > 0 ? 1 - VI_W.armorShredPct : 1)
          : target.armor;
    finalDmg = armor >= 0 ? rawAmount * (100 / (100 + armor)) : rawAmount * (2 - 100 / (100 - armor));
  } else if (dmgType === 'magic') {
    const mr = target.kind === 'player' ? target.stats.mr : target.mr;
    finalDmg = mr >= 0 ? rawAmount * (100 / (100 + mr)) : rawAmount * (2 - 100 / (100 - mr));
  }

  if(target.kind==='player')finalDmg=heroKitFor(target.championId)?.beforeDamage?.(room,target,finalDmg,attacker,sourceTag,dmgType)??finalDmg;
  if(finalDmg<=0)return 0;
  // One active reflection per hit, even with overlapping Annie shields.
  // Reflect the shield absorption + HP actually lost, not overkill or raw damage.
  const reflect=target.kind==='player'&&sourceTag!=='reflect'&&reflectionTarget?.alive&&reflectionTarget.kind!=='structure'&&reflectionTarget.team!==target.team
    ? target.shields.find(s=>s.amount>0&&s.remaining>0&&s.reflect)?.reflect
    : undefined;
  // Round nicely for display while keeping precision for lethal checks
  const displayDmg = Math.max(1, Math.round(finalDmg));

  // Record attacker stats & aggro
  if (attacker && attacker.kind === 'player') {
    if (target.kind === 'player' && target.team !== attacker.team) {
      attacker.damageDealt += displayDmg;
      target.recentDamagers.set(attacker.id, room.time);
      attacker.recentVictimsDamaged.set(target.id, room.time);
      if(sourceTag==='aa')for(const s of attacker.shields)if(s.attackBonus&&s.amount>0&&s.remaining>0&&s.contributorId!==attacker.id)recordControlContribution(room,target,s.contributorId);
      if(dmgType!=='true'&&target.resistanceBuff&&target.resistanceBuff.remaining>0&&target.resistanceBuff.sourceId!==target.id)
        recordControlContribution(room,attacker,target.resistanceBuff.sourceId);
      // Turret aggro switch when damaging an enemy champion
      room.switchTurretAggro(attacker, target);
    } else if(target.kind==='structure'&&target.structureType==='turret'&&target.team!==attacker.team){
      target.contributors.add(attacker.id);
    } else if (target.kind === 'minion' && target.team !== attacker.team) {
      target.recentDamagers.set(attacker.id, room.time);
    }
  }

  // Malphite Granite Shield timer ALWAYS resets on taking any damage (even if absorbed!)
  if (target.kind === 'player') {
    target.lastDamagedTime = room.time;
    if (target.championId === 'malphite') {
      target.malphitePassiveTimer = MALPHITE_P.getRechargeTime(target.level);
    }
  }

  // Magic-only absorbs magic first; matching ordinary shields follow by expiry.
  let remaining = finalDmg;
  if (target.kind === 'player' && target.shields.length > 0) {
    const graniteBefore=hasMalphiteShield(target);let attackShieldBroken=false;
    target.shields.sort((a,b)=>Number(!!b.magicOnly)-Number(!!a.magicOnly)||(a.remaining-b.remaining));
    for (let i = 0; i < target.shields.length && remaining > 0; i++) {
      const s = target.shields[i];
      if(!canShieldAbsorb(s,dmgType))continue;
      const absorbed = Math.min(s.amount, remaining);
      s.amount -= absorbed;
      if(s.amount<=0&&s.attackBonus!==undefined)attackShieldBroken=true;
      if(absorbed>0&&attacker?.kind==='player'&&s.contributorId&&s.contributorId!==target.id)recordControlContribution(room,attacker,s.contributorId);
      remaining -= absorbed;
      if(s.amount<=0&&s.magicOnly)room.emitEffect({kind:'hero_area',x:target.x,y:target.y,radius:target.radius+14,color:'#c9a2ff'},{subjectId:target.id});
      if (s.amount <= 0 && s.source === 'malphite_p') {
        room.emitEffect({ kind: 'malphite_shield_break', x: target.x, y: target.y, radius: 42 },{subjectId:target.id});
      }
    }
    target.shields = target.shields.filter((s) => s.amount > 0&&s.remaining>0);
    if(attackShieldBroken||graniteBefore&&!hasMalphiteShield(target))computeStats(target,room);
  }

  const hpBefore=target.hp;
  if (remaining > 0) {
    const floor=target.kind==='player'?Math.max(0,heroKitFor(target.championId)?.minHealth?.(target)??0):0;
    target.hp = Math.max(Math.min(target.hp,floor), target.hp - remaining);
  }

  const healthDamage=Math.max(0,hpBefore-target.hp);
  const reflectedDamage=finalDmg-remaining+healthDamage;
  onHealthDamage?.(healthDamage);

  // Emit floating damage number
  const targetScope=target.kind==='player'?{subjectId:target.id}:undefined;
  room.emitEffect({
    kind: 'dmg',
    x: target.x + (Math.random() - 0.5) * 18,
    y: target.y - (target.kind === 'structure' ? 48 : 28) + (Math.random() - 0.5) * 8,
    text: String(displayDmg),
    dmgType,
    critical,
  },targetScope);

  if (sourceTag === 'aa' || sourceTag === 'skill') {
    room.emitEffect({
      kind: 'hit',
      x: target.x,
      y: target.y,
      color: attacker && attacker.kind === 'player' ? attacker.themeColor.hex : '#e2e8f0',
    },targetScope);
  }

  // Handle death
  if (target.hp <= 0) {
    handleUnitDeath(room, attacker, target);
  }

  if(sourceTag==='skill'&&attacker?.kind==='player'&&target.alive)noteSkillHit(room,attacker,target);
  if(target.kind==='player'){
    heroKitFor(target.championId)?.afterDamage?.(room,target,attacker,finalDmg,sourceTag);
    if(!target.alive)resetLifeHeroState(target);
  }
  if(attacker?.kind==='player'&&attacker.team!==target.team&&sourceTag!=='leona_passive'&&target.alive){
    for(const ally of room.players.values())if(ally!==attacker&&ally.joined&&ally.team===attacker.team&&ally.alive)heroKitFor(ally.championId)?.onAllyDamage?.(room,ally,attacker,target,finalDmg,sourceTag,basicAttackHit);
  }
  if(reflect&&reflectionTarget?.alive&&reflectionTarget.kind!=='structure'&&reflectedDamage>0){
    const owner=room.players.get(reflect.sourceId);
    if(owner)applyDamage(room,owner,reflectionTarget,reflectedDamage*reflect.ratio,'true','reflect');
  }
  return finalDmg;
}

/** A summon earns its owner's damage/kill/assist credit and skill amplification,
 * but a shield reflects to the actual attacking summon, never its remote owner. */
export function applySummonDamage(room:GameRoomContext,owner:PlayerEntity,summon:MinionEntity,target:CombatUnit,amount:number,dmgType:'physical'|'magic'):number{
  return summon.alive?applyDamage(room,owner,target,amount,dmgType,'summon',false,undefined,false,summon):0;
}

/** Bonus damage/splash shares the original AA damage category (aggro, shields,
 * VFX, existing passives) without representing another actual attack hit. */
export function applyAttackBonusDamage(room:GameRoomContext,attacker:PlayerEntity,target:CombatUnit,rawAmount:number,dmgType:'physical'|'magic'|'true'):number{
  return applyDamage(room,attacker,target,rawAmount,dmgType,'aa',false,undefined,false);
}

function handleUnitDeath(
  room: GameRoomContext,
  killer: CombatUnit | null,
  victim: CombatUnit
): void {
  victim.alive = false;
  victim.hp = 0;

  if (victim.kind === 'player') {
    heroKitFor(victim.championId)?.onLeaveCombat?.(room,victim);
    victim.deaths+=1;victim.multiKillCount=0;victim.lastChampionKillTime=undefined;
    victim.respawnTimer=respawnSeconds(victim.level);
    clearLifeCombatState(room,victim);

    if(victim.trainingDummy){
      victim.respawnTimer=TRAINING_DUMMY_RESPAWN;victim.recentDamagers.clear();victim.recentAssistants.clear();
      for(const p of room.players.values())p.recentVictimsDamaged.delete(victim.id);
      room.emitEffect({kind:'death',x:victim.x,y:victim.y,color:victim.themeColor.hex});
      return;
    }
    if (victim.team === 'blue') room.redKills += 1;
    else room.blueKills += 1;

    const enemyTeam = victim.team === 'blue' ? 'red' : 'blue';
    const takedown=awardChampionTakedown(room,killer,victim);
    const champKiller=takedown.killer;

    // Grant kill XP to enemy team nearby
    room.grantXp(enemyTeam, victim.x, victim.y, XP_REWARDS.championBase + victim.level * XP_REWARDS.championPerLevel, champKiller?.id);

    room.emitEffect({
      kind: 'death',
      x: victim.x,
      y: victim.y,
      color: victim.themeColor.hex,
    });
    room.broadcastKillFeed(champKiller ?? killer,victim,takedown.assistants,takedown.multiKill);
    victim.recentDamagers.clear();
  } else if (victim.kind === 'minion') {
    const enemyTeam = victim.team === 'blue' ? 'red' : 'blue';
    if(victim.summon){room.minions.delete(victim.id);return;}
    if (killer && killer.kind === 'player' && killer.team === enemyTeam) {
      const oldMaxHp = killer.stats.maxHp;
      killer.cs += 1;
      if(victim.minionType==='cannon')killer.cannonCs++;
      computeStats(killer, room);
      if(killer.alive)killer.hp = Math.min(killer.stats.maxHp, killer.hp + killer.stats.maxHp-oldMaxHp);
      const bonus=XP_REWARDS.lastHitBonus[victim.minionType];
      room.addPlayerXp(killer,bonus);
      heroKitFor(killer.championId)?.onMinionKill?.(room,killer,victim);
      room.emitEffect({kind:'text',x:victim.x,y:victim.y-36,text:(victim.minionType==='cannon'?'炮车 +1 · 属性 ×'+CANNON_FARM_MULTIPLIER:'补刀 +1')+' · EXP +'+bonus,color:'#ffe2a0'});
    }
    room.grantXp(enemyTeam, victim.x, victim.y, XP_REWARDS.minion[victim.minionType], killer?.id);
    room.minions.delete(victim.id);
  } else if (victim.kind === 'structure') {
    victim.targetId = null;
    room.emitEffect({
      kind: 'turret_destroy',
      x: victim.x,
      y: victim.y,
      radius: 90,
      color: victim.team === 'blue' ? '#60a5fa' : '#f87171',
    });
    const enemyTeam = victim.team === 'blue' ? 'red' : 'blue';
    awardTurretDestroy(room,killer,victim);
    if(victim.structureType==='turret')room.grantXp(enemyTeam, victim.x, victim.y, XP_REWARDS.turret);
    if(victim.structureType==='inhibitor'){room.grantXp(enemyTeam,victim.x,victim.y,XP_REWARDS.inhibitor);room.emitEffect({kind:'text',x:victim.x,y:victim.y-68,text:'小水晶摧毁 · 敌方超级兵即将出发',color:'#ffe2a0'});}
    if (victim.structureType === 'nexus') {
      room.matchState = 'ended';
      room.winner = enemyTeam;
      room.rematchVotes.clear();
    }
  }
}

export function applyHeal(room: GameRoomContext, target: PlayerEntity, amount: number): void {
  if (!target.alive || amount <= 0) return;
  const before = target.hp;
  target.hp = Math.min(target.stats.maxHp, target.hp + amount);
  const actual = Math.round(target.hp - before);
  if (actual >= 1) {
    room.emitEffect({
      kind: 'heal',
      x: target.x + (Math.random() - 0.5) * 14,
      y: target.y - 34,
      text: `+${actual}`,
      dmgType: 'heal',
    },{subjectId:target.id});
  }
}

export function applyCC(
  room: GameRoomContext,
  target: CombatUnit,
  type: 'stun' | 'knockup' | 'knockback' | 'slow' | 'as_slow' | 'root' | 'silence' | 'blind',
  duration: number,
  magnitude = 0,
  sourceId?: string
): boolean {
  if (!target.alive || target.kind === 'structure'||(target.kind==='player'&&isUntargetable(target))) return false;

  const targetScope=target.kind==='player'?{subjectId:target.id}:undefined;
  if(target.kind==='player'&&hasControlShield(target)){room.emitEffect({kind:'text',x:target.x,y:target.y-46,text:'魔法免疫控制',color:'#c9a2ff'},targetScope);return false;}
  if (target.kind === 'player' && target.unstoppable) {
    room.emitEffect({
      kind: 'text',
      x: target.x,
      y: target.y - 46,
      text: '不可阻挡!',
      color: '#fbbf24',
    },targetScope);
    return false;
  }

  if(target.kind==='player')duration=heroKitFor(target.championId)?.modifyCCDuration?.(target,type,duration)??duration;
  if(duration<=0)return false;

  if(type==='root'){
    if(duration>0)recordControlContribution(room,target,sourceId);
    target.rootRemaining=Math.max(target.rootRemaining,duration);
    if(target.kind==='player')interruptOrdinaryDash(target);
    room.emitEffect({kind:'text',x:target.x,y:target.y-44,text:'禁锢!',color:'#fde047'},targetScope);
    return true;
  }
  if(type==='blind'){
    recordControlContribution(room,target,sourceId);
    target.blindRemaining=Math.max(target.blindRemaining??0,duration);
    room.emitEffect({kind:'text',x:target.x,y:target.y-44,text:'失明!',color:'#f6d996'},targetScope);
    return true;
  }

  if(type==='silence'){
    if(duration>0)recordControlContribution(room,target,sourceId);
    if(target.kind==='player'){
      target.silenceRemaining=Math.max(target.silenceRemaining,duration);
      interruptViQCharge(room,target);
      heroKitFor(target.championId)?.onCastInterrupted?.(room,target);
    }
    room.emitEffect({kind:'text',x:target.x,y:target.y-44,text:'沉默!',color:'#fde047'},targetScope);
    return true;
  }
  if (type === 'slow') {
    if(duration>0&&magnitude>0)recordControlContribution(room,target,sourceId);
    applySlow(target,magnitude,duration);
    return true;
  }

  if (type === 'as_slow') {
    if(duration>0&&magnitude>0)recordControlContribution(room,target,sourceId);
    applyAsSlow(target,magnitude,duration);
    return true;
  }

  // Record a successful cast even if a longer existing hard CC still owns the timer.
  recordControlContribution(room,target,sourceId);
  if (duration >= target.ccHardRemaining || target.ccHardType === null) {
    target.ccHardType = type;
    target.ccHardRemaining = duration;
    if (target.kind === 'player') {
      target.ccHardTotal = duration;
    }
  }

  if(target.kind==='player')interruptForHardControl(room,target);

  const label = type === 'knockup' ? '击飞!' : type === 'knockback' ? '击退!' : '眩晕!';
  room.emitEffect({
    kind: 'text',
    x: target.x,
    y: target.y - 44,
    text: label,
    color: '#fde047',
  },targetScope);
  return true;
}

export function interruptForHardControl(room:GameRoomContext,target:PlayerEntity):void{
    target.aaWindup = 0;
    target.aaWindupTargetId = null;
    target.aaEmpoweredSnapshot=false;
    target.pendingCast = null;
    interruptViQCharge(room,target);
    heroKitFor(target.championId)?.onCastInterrupted?.(room,target);
    interruptOrdinaryDash(target);
}

export function clearVayneWFromOtherTargets(room: GameRoomContext, vayne: PlayerEntity, newTargetId: string): void {
  if (vayne.vayneWCurrentTargetId && vayne.vayneWCurrentTargetId !== newTargetId) {
    const prev = room.getUnit(vayne.vayneWCurrentTargetId);
    if (prev && (prev.kind === 'player' || prev.kind === 'minion')) {
      prev.vayneWStacksBy.delete(vayne.id);
    }
    vayne.vayneWStacksOnTarget = 0;
  }
  vayne.vayneWCurrentTargetId = newTargetId;
}

export function applyVayneWStack(
  room: GameRoomContext,
  vayne: PlayerEntity,
  target: CombatUnit
): void {
  if (vayne.championId !== 'vayne' || vayne.ranks.W <= 0) return;
  if (target.kind === 'structure' || !target.alive) return;

  // Exact 1:1 rule: switching targets clears stacks from previous target
  clearVayneWFromOtherTargets(room, vayne, target.id);

  const cur = (target.vayneWStacksBy.get(vayne.id) ?? 0) + 1;
  if (cur >= VAYNE_W.stackCount) {
    target.vayneWStacksBy.delete(vayne.id);
    vayne.vayneWStacksOnTarget = 0;

    const rIdx = vayne.ranks.W - 1;
    const maxHp = target.kind === 'player' ? target.stats.maxHp : target.maxHp;
    let dmg = Math.max(VAYNE_W.minDmg[rIdx], maxHp * VAYNE_W.maxHpRatio[rIdx]);
    if (target.kind === 'minion') {
      dmg = Math.min(VAYNE_W.minionCap, dmg);
    }
    room.emitEffect({
      kind: 'vayne_w_proc',
      x: target.x,
      y: target.y,
      radius: 44,
      color: vayne.themeColor.light,
    },target.kind==='player'?{subjectId:target.id}:undefined);
    applyDamage(room, vayne, target, dmg, 'true', 'vayne_w');
  } else {
    target.vayneWStacksBy.set(vayne.id, cur);
    vayne.vayneWStacksOnTarget = cur;
  }
}

export function applyViWStack(
  room: GameRoomContext,
  vi: PlayerEntity,
  target: CombatUnit
): void {
  if (vi.championId !== 'vi' || vi.ranks.W <= 0) return;
  if (target.kind === 'structure' || !target.alive) return;

  // Independent per target, 4s duration
  const entry = target.viWStacksBy.get(vi.id);
  const cur = (entry ? entry.count : 0) + 1;

  if (cur >= VI_W.stackCount) {
    target.viWStacksBy.delete(vi.id);
    const rIdx = vi.ranks.W - 1;
    const maxHp = target.kind === 'player' ? target.stats.maxHp : target.maxHp;
    const bonusPct = vi.stats.bonusAd / VI_W.bonusAdPer1Pct / 100;
    const dmg = maxHp * (VI_W.maxHpRatio[rIdx] + bonusPct);

    // Shred 20% armor for 4s
    target.armorShredRemaining = VI_W.shredDuration;
    if(target.kind==='player')computeStats(target,room);
    // Grant Vi AS buff for 4s
    vi.viWAsBuffPct = VI_W.asBonusPct[rIdx];
    vi.viWAsBuffTimer = VI_W.asDuration;
    // Reduce Vi Passive Blast Shield remaining CD by 4s!
    if (vi.viPassiveCd > 0) {
      vi.viPassiveCd = Math.max(0, vi.viPassiveCd - VI_W.passiveCdRefund);
    }

    room.emitEffect({
      kind: 'vi_w_proc',
      x: target.x,
      y: target.y,
      radius: 48,
      color: vi.themeColor.hex,
    },target.kind==='player'?{subjectId:target.id}:undefined);
    applyDamage(room, vi, target, dmg, 'physical', 'vi_w');
  } else {
    target.viWStacksBy.set(vi.id, { count: cur, timer: VI_W.stackDuration });
  }
}

export function triggerViPassiveShield(room: GameRoomContext, vi: PlayerEntity): void {
  if (vi.championId !== 'vi' || !vi.alive) return;
  if (vi.viPassiveCd > 0) return;

  const amount = Math.round(vi.stats.maxHp * VI_P.shieldMaxHpRatio);
  // Replace existing Vi shield if any
  vi.shields = vi.shields.filter((s) => s.source !== 'vi_p');
  vi.shields.push({
    source: 'vi_p',
    amount,
    remaining: VI_P.duration,
  });
  vi.viPassiveCd = VI_P.getCd(vi.level);

  room.emitEffect({
    kind: 'vi_shield',
    x: vi.x,
    y: vi.y,
    radius: 40,
    color: vi.themeColor.light,
  },{subjectId:vi.id});
}
