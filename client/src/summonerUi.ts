import {remainingSkillFraction,skillDurationBorder} from './skillDurationIndicator.ts';
import type { SnapshotSummonerState, SummonerId, SummonerSlot } from './protocol';

export const SUMMONER_SLOTS = ['D','F'] as const;
export const DEFAULT_SUMMONERS: [SummonerId,SummonerId] = ['flash','snowball'];

export const SUMMONER_CHOICES = {
  flash: { name:'闪现', description:'向光标方向短距离瞬移。', tint:'#ffd45e' },
  ghost: { name:'疾走', description:'短时间提升移动速度。', tint:'#85ffe6' },
  barrier: { name:'屏障', description:'短时间获得护盾。', tint:'#ffe286' },
  exhaust: { name:'虚弱', description:'指定敌方英雄，降低移速与输出。', tint:'#da91ff' },
  snowball: { name:'雪球', description:'投掷雪球，命中后再次施放冲向标记目标。', tint:'#a9edff' },
} satisfies Record<SummonerId,{name:string;description:string;tint:string}>;
export const SUMMONER_IDS = Object.keys(SUMMONER_CHOICES) as SummonerId[];

export function isSummonerSlot(key:string|null|undefined):key is SummonerSlot {
  return key==='D'||key==='F';
}

export function selectSummoner(
  selected:readonly [SummonerId,SummonerId],slot:SummonerSlot,id:SummonerId,
):[SummonerId,SummonerId] {
  const index=slot==='D'?0:1;
  if(!Object.hasOwn(SUMMONER_CHOICES,id)||selected[1-index]===id)return [...selected];
  return index===0?[id,selected[1]]:[selected[0],id];
}

export function canCastSummoner(s:SnapshotSummonerState|undefined):boolean {
  return !!s&&(s.cd<=0||s.id==='snowball'&&!!s.markedCast);
}

export function needsSummonerAim(s:SnapshotSummonerState):boolean {
  return s.id==='flash'||s.id==='exhaust'||s.id==='snowball'&&!s.markedCast;
}

export function spellIcon(id:SummonerId):string {
  const paths:Record<SummonerId,string>={
    flash:'<path fill="#f9ba35" d="M18 2h12L19 14h10L7 34l5-15H3z"/><path fill="#fff9b7" d="M18 2h6L15 16h7L8 32l8-18h-7z"/><path stroke="#ffeab7" stroke-width="2" d="M31 4v5M29 6h5M5 24v5M3 27h5"/>',
    ghost:'<path fill="#38bfc1" d="M9 34l8-14H5L19 3h14L20 19h12L18 34l2-12z"/><path fill="#b5ffe7" d="M8 18L20 5h8L17 20h7L14 33l3-15z"/><path stroke="#8dffeb" stroke-width="2" d="M5 8h8M2 13h6M26 25h8M23 30h7"/>',
    barrier:'<path fill="#966329" stroke="#f9df85" stroke-width="2" d="M18 3l13 5v10c0 6-5 11-13 15C10 29 5 24 5 18V8z"/><path fill="#ffe5a5" d="M18 7l9 3v8c0 4-4 8-9 11z"/><path stroke="#fff7cb" stroke-width="2" d="M18 9v17M9 13h18"/>',
    exhaust:'<path fill="#421f71" stroke="#af68e6" stroke-width="2" d="M5 11L13 5l7 7-5 6L8 18zM17 24l5-7 8 1 2 7-9 7z"/><path stroke="#f2c3ff" stroke-width="3" d="M12 24l13-13M6 29l4-4M26 6l4-4"/><path stroke="#e191ff" stroke-width="2" d="M7 6l-3-3M29 33l4 2M4 20h5M28 13h6"/>',
    snowball:'<path fill="#458ab2" d="M6 10L15 4h13l7 10-3 13-12 7-13-5-5-10z"/><path fill="#d1f7ff" d="M9 10l9-4h9l6 9-5 10-12 5-9-4-3-10z"/><path fill="#fff" d="M11 10l8-3 8 3-4 6-10 3-5-4z"/><path stroke="#85d5f8" stroke-width="2" d="M10 23l7-2 5 5M27 17l5 3"/>',
  };
  return `<svg class="summoner-icon" viewBox="0 0 36 36" aria-hidden="true" shape-rendering="crispEdges">${paths[id]}</svg>`;
}

const escape=(str:string)=>str.replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]??c));

export function summonSelectionMarkup(selected:readonly [SummonerId,SummonerId]):string{
  return `<section class="summoner-selection" aria-label="选择召唤师技能">
    <div class="summoner-selection-heading">召唤师技能 <span>每个栏位选一个，不可重复</span></div>
    <div class="summoner-choice-grid">
      ${SUMMONER_SLOTS.map((slot,i)=>`<div class="summoner-choices" role="group" aria-label="${slot} 技能">
        <b class="summoner-slot-label">${slot}</b>
        ${SUMMONER_IDS.map(id=>{
          const chosen=selected[i]===id,disabled=selected[1-i]===id;
          return `<button type="button" class="summoner-choice ${chosen?'selected':''}" data-summoner-choice="${id}" data-slot="${slot}" aria-pressed="${chosen}" ${disabled?'disabled':''} title="${SUMMONER_CHOICES[id].description}" style="--spell-tint:${SUMMONER_CHOICES[id].tint}">
            ${spellIcon(id)}<span>${SUMMONER_CHOICES[id].name}</span>
          </button>`;
        }).join('')}
      </div>`).join('')}
    </div>
  </section>`;
}

export function summonerHudMarkup(spells:Record<SummonerSlot,SnapshotSummonerState>|undefined,alive:boolean):string{
  if(!spells)return '';
  return `<div class="summoner-hud-group" role="group" aria-label="召唤师技能">
    ${SUMMONER_SLOTS.map(slot=>{
      const st=spells[slot],choice=SUMMONER_CHOICES[st.id];if(!choice)return '';
      const ready=alive&&canCastSummoner(st),recast=st.id==='snowball'&&!!st.markedCast;
      const cd=st.cd>0&&!recast,active=st.active||recast;
      const duration=remainingSkillFraction(st,alive);
      return `<button class="skill-slot summoner-spell ${ready?'ready':''}  ${active?'active-glow':''} ${duration!==undefined?'timed-active':''}" type="button" data-summoner="${slot}" data-tip="${slot}" aria-label="${slot} ${escape(st.name)}" aria-disabled="${!ready}" style="--spell-tint:${choice.tint}">
        <span class="skill-key">${slot}</span>${spellIcon(st.id)}
        <span class="skill-name-mini">${escape(st.name)}</span>
         ${cd?`<span class="skill-cd-overlay">${duration!==undefined?'CD ':''}${st.cd>1?Math.ceil(st.cd):st.cd.toFixed(1)}</span>`:''}
        ${recast?'<span class="summoner-recast">再次施放</span>':''}
        ${skillDurationBorder(duration)}
      </button>`;
    }).join('')}
  </div>`;
}
