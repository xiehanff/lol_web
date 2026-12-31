import {clearAsSlows,clearResistances,clearSlows} from './timedEffects.js';
import {MALPHITE_P,VI_E,VI_Q} from './champions.js';
import {cooldownRate} from './growthStats.js';
import {resetHeroState} from './heroKits.js';
import {cancelFollow,resetFollow} from './skillFollow.js';
import {getSkillMaxCd} from './skillRules.js';
import type {GameRoomContext,PlayerEntity} from './types.js';

const fade=(value:number,dt:number)=>Math.max(0,value-dt);

/** These are timers and charges spent by casts, not buffs granted by them.
 * Count down with the same clocks whether the hero is alive or dead. */
export function tickDurableCombatCooldowns(p:PlayerEntity,dt:number):void {
  const skillDt=dt*cooldownRate(p);
  for(const skill of ['Q','W','E','R'] as const)p.cooldowns[skill]=fade(p.cooldowns[skill],skillDt);
  if(p.championId==='vi'){
    p.viPassiveCd=fade(p.viPassiveCd,dt);
    if(p.ranks.E>0&&p.viECharges<VI_E.maxCharges){
      const interval=VI_E.rechargeCd[p.ranks.E-1];
      if(p.viERechargeTimer<=0)p.viERechargeTimer=interval;
      p.viERechargeTimer-=skillDt;
      while(p.viERechargeTimer<=0&&p.viECharges<VI_E.maxCharges){
        p.viECharges++;
        p.viERechargeTimer=p.viECharges<VI_E.maxCharges?p.viERechargeTimer+interval:0;
      }
    }else if(p.viECharges>=VI_E.maxCharges)p.viERechargeTimer=0;
  }else if(p.championId==='malphite'){
    p.malphitePassiveTimer=fade(p.malphitePassiveTimer,dt);
  }
  // The active HeroKit ticks these two passive clocks when alive. Do not
  // run arbitrary skill/attack callbacks for dead players just to age them.
  if(!p.alive){
    if(p.championId==='blitzcrank')p.heroState.barrierCd=fade(p.heroState.barrierCd??0,dt);
    if(p.championId==='maokai')p.heroState.sapCooldown=fade(p.heroState.sapCooldown??0,dt);
  }
}

export function restoreReadyMalphiteShield(p:PlayerEntity):void {
  if(p.championId!=='malphite'||!p.alive||p.malphitePassiveTimer>0)return;
  const amount=Math.round(p.stats.maxHp*MALPHITE_P.shieldMaxHpRatio);
  const existing=p.shields.find(s=>s.source==='malphite_p');
  if(existing)existing.amount=amount;
  else p.shields.push({source:'malphite_p',amount,remaining:Infinity});
  p.malphitePassiveTimer=0;
}

/** Stop movement from an ordinary dash without invoking its completion/hit
 * callback. An unstoppable ultimate and independent forced displacement are
 * not the same as an interruptible player dash. */
export function interruptOrdinaryDash(p:PlayerEntity):void {
  if(!p.dash||p.unstoppable)return;
  if(p.dash.kind==='vi_q')cancelFollow(p);
  p.dash=null;
  if(p.anim==='dash'){p.anim='idle';p.animTimer=0;}
}

/** Called before death rewards, but after the kit's onLeaveCombat hook.
 * Existing damage/assist history stays until the reward code has read it. */
export function clearLifeCombatState(room:GameRoomContext,p:PlayerEntity):void {
  // Vayne Q is paid but starts its cooldown only when consumed or expiring.
  // Death is expiration too; capture the current R modifier before clearing it.
  if(p.championId==='vayne'&&p.vayneQWaitingCd)p.cooldowns.Q=getSkillMaxCd(p,'Q');
  if(p.championId==='vi'&&p.viQCharging)p.cooldowns.Q=VI_Q.interruptedCooldown;

  p.anim='dead';p.animTimer=0;p.castSkill=undefined;p.z=0;
  p.moveTarget=null;p.attackTargetId=null;p.attackMoveTarget=null;p.pendingCast=null;p.resumeAttackOnlyInRange=false;
  p.aaCooldown=0;p.aaRecoveryUntilTick=0;p.aaWindup=0;p.aaWindupTargetId=null;p.aaEmpoweredSnapshot=false;resetFollow(p);
  p.dash=null;p.knockback=null;p.unstoppable=false;
  p.shields=[];p.ccHardType=null;p.ccHardRemaining=0;p.ccHardTotal=0;
  p.rootRemaining=0;p.silenceRemaining=0;p.blindRemaining=0;p.charm=undefined;
  clearSlows(p);clearAsSlows(p);
  p.hastePct=0;p.hasteRemaining=0;p.armorShredRemaining=0;p.attackDamageReduction=undefined;clearResistances(p);
  p.invisibleRemaining=0;p.inBush=false;p.bushRevealTimer=0;p.moveSpeedBonusActive=false;
  p.lastDamagedTime=-99;p.recentVictimsDamaged.clear();
  p.summonerState={};p.summonerTargets={};p.exhaust=undefined;

  p.vayneQEmpowered=false;p.vayneQEmpowerTimer=0;p.vayneQWaitingCd=false;
  p.vayneRRemaining=0;p.vayneRMaxDuration=0;
  p.vayneWCurrentTargetId=null;p.vayneWStacksOnTarget=0;
  p.malphiteWActiveTimer=0;p.malphiteWFirstHitReady=false;
  p.viQCharging=false;p.viQChargeElapsed=0;p.viQAimX=p.x;p.viQAimY=p.y;
  p.viECastDelay=0;p.viEEmpowered=false;p.viEEmpowerTimer=0;
  p.viWAsBuffTimer=0;p.viWAsBuffPct=0;
  p.vayneWStacksBy.clear();p.viWStacksBy.clear();
  if(p.championId==='vi'||p.championId==='vayne'){
    for(const unit of [...room.players.values(),...room.minions.values()]){
      unit.vayneWStacksBy.delete(p.id);unit.viWStacksBy.delete(p.id);
    }
  }
}

/** Call after afterDamage so that kit-specific death cleanup can observe its
 * old transient state. Replacing the state invalidates late cast callbacks
 * while the match-growth record and legitimate pending cooldowns survive. */
export function resetLifeHeroState(p:PlayerEntity):void {
  const passiveKey=p.championId==='blitzcrank'?'barrierCd':p.championId==='maokai'?'sapCooldown':undefined;
  const cd=passiveKey?p.heroState[passiveKey]??0:0;
  resetHeroState(p);
  if(passiveKey)p.heroState[passiveKey]=cd;
}
