import {tailwindBonus} from './tailwindBonus.js';
import {TICK_RATE} from './constants.js';
import {summonerMoveMultiplier} from './summonerSpells.js';
import {TRAINING_DUMMY_HP} from './training.js';
import {
  CHAMPIONS, basicAttackOf,
  COMBAT_TUNING, levelAttackSpeedBonus,
  FARM_GROWTH, CANNON_FARM_MULTIPLIER,
  MALPHITE_W,
  VAYNE_P,
  VAYNE_R,
  VI_E,
  VI_Q,
  VI_W
} from './champions.js';
import {participationStats} from './growthStats.js';
import { heroKitFor } from './heroKits.js';
import {applyResistance} from './timedEffects.js';
import type {
  GameRoomContext,
  MinionEntity,
  PlayerEntity,
  ShieldEntry,
  StructureEntity
} from './types.js';

export function applyAttackDamageReduction(p:PlayerEntity,amount:number,duration:number):void{
  if(!p.alive||amount<=0||duration<=0)return;
  if(!p.attackDamageReduction||p.attackDamageReduction.remaining<=0||amount>=p.attackDamageReduction.amount)p.attackDamageReduction={amount,remaining:duration};
  computeStats(p);
}
/** One timed dual-resistance effect per hero; stronger grants take priority. */
export function applyResistanceBuff(p:PlayerEntity,amount:number,duration:number,sourceId:string,room?:GameRoomContext):void{
  if(!p.alive||amount<=0||duration<=0)return;
  applyResistance(p,amount,duration,sourceId);
  computeStats(p,room);
}
/** An attack reset affects the cooldown, not the new swing's windup. */
export function startBasicAttackWindup(p:PlayerEntity,targetId:string):void {
  const aa=basicAttackOf(p.championId);
  p.aaWindup=Math.min(aa.windupMax,aa.windupFactor/p.stats.as);
  p.aaWindupTargetId=targetId;
  p.aaEmpoweredSnapshot=p.vayneQEmpowered||p.viEEmpowered||p.malphiteWActiveTimer>0;
  p.aaCooldown=1/p.stats.as;p.anim='attack';p.animTimer=aa.animationSeconds;
}
/** Skill recovery is independent of cooldown resets and movement. Absolute
 * ticks avoid losing the first recovery tick when a skill is cast before update. */
export function holdBasicAttackRecovery(p:PlayerEntity,tick:number,seconds:number):number {
  const until=tick+Math.ceil(seconds*TICK_RATE-1e-9);
  p.aaRecoveryUntilTick=Math.max(p.aaRecoveryUntilTick??0,until);
  return until;
}
export function basicAttackReady(p:PlayerEntity,tick:number):boolean {
  return p.aaCooldown<=0&&tick>=(p.aaRecoveryUntilTick??0);
}

/** Cancel only the unfinished attack and restart the attack timer.
 * Already launched projectiles/damage, attack orders and movement are untouched.
 * Call after a resetting skill has successfully been paid for.
 */
export function resetBasicAttack(p: PlayerEntity, preserveWindup=false): void {
  p.aaCooldown = 0;
  // An instant empowerment can arm the next strike without discarding an
  // ordinary swing already committed by the server. The hit uses its original
  // empowerment snapshot; explicit move/stop/control still cancel it normally.
  if(preserveWindup&&p.aaWindup>0&&p.aaWindupTargetId)return;
  p.aaWindup = 0;
  p.aaWindupTargetId = null;
  p.aaEmpoweredSnapshot = false;
  if (p.anim === 'attack') {
    p.animTimer = 0;
    p.anim = 'idle';
  }
}

/** Prediction and damage resolution must count precisely the same active shields. */
export function canShieldAbsorb(shield:ShieldEntry,dmgType:'physical'|'magic'|'true'):boolean {
  return shield.amount>0&&shield.remaining>0&&(!shield.magicOnly||dmgType==='magic');
}
export function getAbsorbableShield(p:PlayerEntity,dmgType:'physical'|'magic'|'true'):number {
  return p.shields.reduce((sum,s)=>sum+(canShieldAbsorb(s,dmgType)?s.amount:0),0);
}

export function getTotalShield(p: PlayerEntity): number {
  let total = 0;
  for (const s of p.shields) {
    if (s.amount > 0) total += s.amount;
  }
  return total;
}

export function hasControlShield(p:PlayerEntity):boolean{return p.shields.some(s=>s.blocksControl&&s.amount>0&&s.remaining>0);}
export function getMagicShield(p:PlayerEntity):number{
  return p.shields.reduce((sum,s)=>sum+(s.magicOnly&&s.amount>0?s.amount:0),0);
}

export function hasMalphiteShield(p: PlayerEntity): boolean {
  return p.championId === 'malphite' && p.shields.some((s) => s.source === 'malphite_p' && s.amount > 0);
}

export function hasViShield(p: PlayerEntity): boolean {
  return p.championId === 'vi' && p.shields.some((s) => s.source === 'vi_p' && s.amount > 0);
}

export function computeStats(p: PlayerEntity, room?: GameRoomContext): void {
  if(p.trainingDummy){
    p.moveSpeedBonusActive=false;
    p.stats={maxHp:TRAINING_DUMMY_HP,maxMp:0,baseAd:0,bonusAd:0,ad:0,armor:0,mr:0,as:1,ms:220,range:0,critChancePct:0,abilityHaste:0,skillAmpPct:0};
    return;
  }
  const def = CHAMPIONS[p.championId];
  const lvScale = p.level - 1;
  const growth=participationStats(p);
  const late=def.lateGrowth,lateLevels=late?Math.max(0,lvScale+1-late.afterLevel):0;
  const farm=p.cs+(CANNON_FARM_MULTIPLIER-1)*p.cannonCs;

  const maxHp = Math.round(def.hp + def.hpPerLv * lvScale + (late?.hpPerLevel??0)*lateLevels + farm * FARM_GROWTH.maxHp + growth.maxHp);
  const maxMp = Math.round(def.mp + def.mpPerLv * lvScale);
  const baseAd = def.ad + def.adPerLv * lvScale;

  let shieldAd=0;
  for(const s of p.shields)if(s.amount>0&&s.remaining>0&&s.attackBonus!==undefined)shieldAd=Math.max(shieldAd,s.attackBonus);
  let bonusAd = farm * FARM_GROWTH.bonusAd + growth.bonusAd + shieldAd;
  if (p.championId === 'vayne' && p.vayneRRemaining > 0 && p.ranks.R > 0) {
    bonusAd += VAYNE_R.bonusAd[p.ranks.R - 1];
  }
  const ad = baseAd + bonusAd;

  // Armor calculation
  let armor = def.armor + def.armorPerLv * lvScale + (late?.armorPerLevel??0)*lateLevels + farm * FARM_GROWTH.armor + growth.armor;
  if (p.championId === 'malphite' && p.ranks.W > 0) {
    let pct = MALPHITE_W.passiveArmorPct[p.ranks.W - 1];
    if (hasMalphiteShield(p)) {
      pct *= MALPHITE_W.shieldArmorMultiplier; // Tripled while Granite Shield is active (1:1 LOL rule!)
    }
    armor *= 1 + pct;
  }
  if (p.armorShredRemaining > 0) {
    armor *= 1 - VI_W.armorShredPct;
  }

  let mr = def.mr + def.mrPerLv * lvScale + (late?.mrPerLevel??0)*lateLevels + farm * FARM_GROWTH.mr + growth.mr;
  if(p.resistanceBuff&&p.resistanceBuff.remaining>0){armor+=p.resistanceBuff.amount;mr+=p.resistanceBuff.amount;}

  // Attack Speed calculation
  let bonusAsPct = levelAttackSpeedBonus(p.championId,p.level) + farm * FARM_GROWTH.attackSpeedPct + growth.attackSpeedPct;
  if (p.championId === 'vi' && p.viWAsBuffTimer > 0) {
    bonusAsPct += p.viWAsBuffPct;
  }
  let as = def.as * (1 + bonusAsPct);
  if(p.championId==='vayne'&&p.vayneRRemaining>0&&p.ranks.R>0){
    as*=1+VAYNE_R.attackSpeedBonusPct[p.ranks.R-1];
  }
  if (p.asSlowRemaining > 0) {
    as *= Math.max(COMBAT_TUNING.minSlowMultiplier, 1 - p.asSlowPct);
  }
  as = Math.min(COMBAT_TUNING.maxAttackSpeed, Math.max(COMBAT_TUNING.minAttackSpeed, as));

  // Movement Speed calculation
  let flatMsBonus = 0;
  if (p.championId === 'vayne' && room && p.moveTarget) {
    const mdx = p.moveTarget.x - p.x;
    const mdy = p.moveTarget.y - p.y;
    const mLen = Math.hypot(mdx, mdy);
    if (mLen > 5) {
      const mnx = mdx / mLen;
      const mny = mdy / mLen;
      const enemyTeam = p.team === 'blue' ? 'red' : 'blue';
      for (const other of room.players.values()) {
        if (!other.joined || !other.alive || other.team !== enemyTeam) continue;
        if (!room.isEnemyVisibleToTeam(other, p.team)) continue;
        const edx = other.x - p.x;
        const edy = other.y - p.y;
        const dist = Math.hypot(edx, edy);
        if (dist > 0 && dist <= VAYNE_P.searchRange) {
          const dot = (edx / dist) * mnx + (edy / dist) * mny;
          if (dot > VAYNE_P.forwardDot) {
            flatMsBonus = p.vayneRRemaining > 0 ? VAYNE_P.ultimateMoveSpeed : VAYNE_P.moveSpeed;
            break;
          }
        }
      }
    }
  }

  const tailwind=tailwindBonus(p,room);
  let ms = (def.ms + flatMsBonus)*(1+tailwind);
  if (p.hasteRemaining > 0) {
    ms *= 1 + p.hastePct;
  }
  if (p.slowRemaining > 0) {
    ms *= Math.max(COMBAT_TUNING.minSlowMultiplier, 1 - p.slowPct);
  }
  if (p.viQCharging) {
    ms *= 1 - VI_Q.selfSlowPct; // Vi Q -15% self MS while charging
  }
  // Smaller arena: preserve the relative speed of champions and buffs.
  ms = Math.max(COMBAT_TUNING.minMoveSpeed, ms * COMBAT_TUNING.moveSpeedMultiplier);

  let range = def.range;
  if (p.championId === 'malphite' && p.malphiteWActiveTimer > 0) {
    range += MALPHITE_W.bonusRange;
  }
  if (p.championId === 'vi' && p.viEEmpowered) {
    range += VI_E.bonusRange;
  }

  p.stats = { maxHp, maxMp, baseAd, bonusAd, ad, armor, mr, as, ms, range,critChancePct:growth.critChancePct,abilityHaste:growth.abilityHaste,skillAmpPct:growth.skillAmpPct };
  heroKitFor(p.championId)?.modifyStats?.(p,p.stats);
  p.stats.ms*=summonerMoveMultiplier(p);
  if(p.attackDamageReduction&&p.attackDamageReduction.remaining>0){p.stats.ad=Math.max(0,p.stats.ad-p.attackDamageReduction.amount);p.stats.bonusAd=Math.max(0,p.stats.ad-p.stats.baseAd);}
  p.moveSpeedBonusActive=tailwind>0||flatMsBonus>0||p.hasteRemaining>0||p.stats.ms>ms+.01;
  p.stats.as=Math.min(COMBAT_TUNING.maxAttackSpeed,Math.max(COMBAT_TUNING.minAttackSpeed,p.stats.as));
  p.stats.ms=Math.max(COMBAT_TUNING.minMoveSpeed,p.stats.ms);
}

export function getStructureInvulnerable(room: GameRoomContext, s: StructureEntity): boolean {
  return s.protectedBy.some(id=>room.structures.get(id)?.alive===true);
}

/** Authoritative single-AA last-hit check for client minion HP bar highlight. */
export function isMinionExecutable(attacker:PlayerEntity,minion:MinionEntity):boolean{
  if(!attacker.alive||attacker.trainingDummy||minion.summon||minion.team===attacker.team||!minion.alive)return false;
  let raw=attacker.stats.ad;
  if(attacker.exhaust&&attacker.exhaust.remaining>0)raw*=1-attacker.exhaust.damageReduction;
  const armor=minion.armor*(minion.armorShredRemaining>0?1-VI_W.armorShredPct:1);
  const dmg=armor>=0?raw*(100/(100+armor)):raw*(2-100/(100-armor));
  return minion.hp<=dmg+1e-9;
}
