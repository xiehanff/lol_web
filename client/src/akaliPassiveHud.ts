import type {SnapshotPlayer} from './protocol';

/** Do not reproduce skill calculations client-side. The live passive values
 * come from the exact authority formula that the empowered hit uses. */
export function akaliPassiveHud(player:Pick<SnapshotPlayer,'championId'|'alive'|'skills'>):string{
  if(player.championId!=='akali'||!player.alive)return '';
  const {passiveActive,passiveStacks,passiveTimer,passiveBonusDamage,passiveBonusRange}=player.skills;
  if(!passiveStacks||passiveTimer===undefined||!Number.isFinite(passiveTimer)||passiveTimer<=0)return '';
  const time=(Math.ceil(passiveTimer*10-1e-8)/10).toFixed(1);
  const ready=passiveActive&&passiveStacks>=2;
  const numbers=ready&&Number.isFinite(passiveBonusDamage)&&Number.isFinite(passiveBonusRange)
    ?`射程 +${passiveBonusRange} · 魔法伤害 +${passiveBonusDamage}`:'';
  return `<div class="akali-passive-hud ${ready?'ready':''}" data-akali-passive="${ready?'armed':'ring'}" aria-label="潜龙印"><strong>${ready?'潜龙印 · 强化普攻':'潜龙印 · 走出圆环'}</strong><span>${numbers||'向外移动加速'} · ${time}s</span></div>`;
}
