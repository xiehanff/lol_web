import type {KillFeedEvent} from './protocol';
export type TimedKill=KillFeedEvent&{expireAt:number};
const names:Record<number,string>={2:'双杀',3:'三杀',4:'四杀',5:'五杀'};
const escape=(v:string)=>v.replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]??c));
const teamColor=(t:string|null)=>t==='blue'?'#93c5fd':t==='red'?'#fca5a5':'#cbd5e1';
export function renderKillFeed(feed:TimedKill[],now:number):string{
 const banner=feed.find(k=>k.multiKill>=2&&k.expireAt-3500>now);
 const eventRows=feed.map(k=>{
  const assistants=(k.assistants??[]).map(p=>'<span style="color:'+teamColor(p.team)+'">'+escape(p.name)+'('+escape(p.champion)+')</span>').join('、');
  const multi=names[k.multiKill]??'';
  return '<div class="kill-item"><div class="kill-main"><strong style="color:'+teamColor(k.killerTeam)+'">'+escape(k.killerName)+(k.killerChamp?'('+escape(k.killerChamp)+')':'')+'</strong><span class="kill-cross">击杀</span><strong style="color:'+teamColor(k.victimTeam)+'">'+escape(k.victimName)+'('+escape(k.victimChamp)+')</strong>'+(multi?'<b class="kill-multi">'+multi+'</b>':'')+'</div>'+(assistants?'<div class="kill-assists">助攻：'+assistants+'</div>':'')+'</div>';
 }).join('');
 return '<div class="kill-feed">'+eventRows+'</div>'+(banner?'<div class="multi-kill-banner" data-count="'+banner.multiKill+'"><strong>'+names[banner.multiKill]+'</strong><span style="color:'+teamColor(banner.killerTeam)+'">'+escape(banner.killerName)+' · '+escape(banner.killerChamp)+'</span></div>':'');
}
