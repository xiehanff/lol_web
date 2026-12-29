/// <reference types="vite/client" />
import './artLab.css';
import type {ChampionId,ChampionMeta,LobbyWelcomeMessage,ThemeColorDef} from '../protocol';
import {getChampionSprite} from '../sprites';
import {heroArtVersion,type ArtDirection,type ArtVersion} from '../heroArtVersion';
import {loadViV2Art,viV2Ready} from '../viV2Sprite';
import {loadHeroV2Art,heroV2Ready,heroV2CellSize} from '../heroV2Sprites';
import {skillIcon} from '../skillIcons';
import {escapeHtml} from '../roomLobbyView';
import {advanceClipFrame,clipsFor} from './poses';

const $=<T extends HTMLElement=HTMLElement>(id:string)=>document.getElementById(id) as T;
const select=(id:string)=>$<HTMLSelectElement>(id);
const checked=(id:string)=>$<HTMLInputElement>(id).checked;
type ReviewStatus='pending'|'pass'|'fix';
type Review={character:ReviewStatus;motion:ReviewStatus;skills:ReviewStatus;notes:string;version:string};
const fields=[['character','角色'],['motion','动作'],['skills','技能']] as const;
const reviews:Record<string,Review>=loadReviews();
let catalog:Record<ChampionId,ChampionMeta>,colors:ThemeColorDef[],version='';
let hero:ChampionId='vayne',color:ThemeColorDef,clipIndex=0,frameIndex=0,playing=true,elapsed=0,lastTime=0;
let mode:'pose'|'battle'='pose',battle:HTMLIFrameElement|null=null;
const reviewKey='lolweb:art-lab:reviews';
function loadReviews():Record<string,Review>{
  try{return JSON.parse(localStorage.getItem('lolweb:art-lab:reviews')??'{}')??{};}catch{return {};}
}
const reviewId=(id:ChampionId)=>heroArtVersion(id)==='v2'?id+':v2':id;
function record():Review{return reviews[reviewId(hero)]??{character:'pending',motion:'pending',skills:'pending',notes:'',version};}
function saveReview(){
  reviews[reviewId(hero)]={character:select('review-character').value as ReviewStatus,motion:select('review-motion').value as ReviewStatus,
    skills:select('review-skills').value as ReviewStatus,notes:$<HTMLTextAreaElement>('notes').value,version};
  try{localStorage.setItem(reviewKey,JSON.stringify(reviews));}catch{/* storage disabled */}
}
function renderReview(){
  const r=record();
  $('review-fields').innerHTML=fields.map(([key,label])=>`<label>${label}<select id="review-${key}" aria-label="${label}验收"><option value="pending">未验收</option><option value="pass">通过</option><option value="fix">待修改</option></select></label>`).join('');
  for(const [key] of fields){const el=select('review-'+key);el.value=r[key];el.addEventListener('change',saveReview);}
  $<HTMLTextAreaElement>('notes').value=r.notes;
}
function paint(canvas:HTMLCanvasElement,pose:Parameters<typeof getChampionSprite>[2],scale:number,direction:ArtDirection='right',empowered=false,id=hero,artVersion:ArtVersion=heroArtVersion(id)){
  const ctx=canvas.getContext('2d')!;
  ctx.clearRect(0,0,canvas.width,canvas.height);ctx.imageSmoothingEnabled=false;
  const sprite=getChampionSprite(id,color,pose,direction==='left',scale,empowered,0,direction,artVersion);
  const ratio=Math.min(1,canvas.width/sprite.width,canvas.height/sprite.height),w=Math.round(sprite.width*ratio),h=Math.round(sprite.height*ratio);
  const x=Math.round((canvas.width-w)/2),y=Math.round((canvas.height-h)/2);
  ctx.drawImage(sprite,x,y,w,h);
}
function renderRoster(){
  const query=$<HTMLInputElement>('search').value.trim().toLowerCase();
  const ids=(Object.keys(catalog) as ChampionId[]).filter(id=>[id,catalog[id].name,catalog[id].role,catalog[id].title].join(' ').toLowerCase().includes(query));
  $('count').textContent=ids.length+' / '+Object.keys(catalog).length;
  $('roster').innerHTML=ids.map(id=>`<button class="hero-card" data-hero="${id}" aria-pressed="${id===hero}"><canvas width="54" height="54"></canvas><strong>${escapeHtml(catalog[id].name)}${heroArtVersion(id)==='v2'?' · V2':''}</strong><small>${escapeHtml(catalog[id].role.split('/')[0])}</small></button>`).join('');
  $('roster').querySelectorAll<HTMLButtonElement>('[data-hero]').forEach(btn=>{
    const id=btn.dataset.hero as ChampionId;paint(btn.querySelector('canvas')!,'idle',1.5,id==='vi'?'down':'right',false,id);
    btn.onclick=()=>{if(id===hero)return;hero=id;clipIndex=0;resetFrame();renderHero();renderRoster();if(mode==='battle')openBattle();};
  });
}
function resetFrame(){frameIndex=0;elapsed=0;lastTime=performance.now();}
function renderPoseCards(){
  const clips=clipsFor(hero);$('poses').innerHTML=clips.map((clip,i)=>`<button data-clip="${i}" aria-pressed="${i===clipIndex}"><canvas width="74" height="74"></canvas><strong>${clip.label}</strong><small>${clip.description}</small></button>`).join('');
  $('poses').querySelectorAll<HTMLButtonElement>('[data-clip]').forEach(btn=>{
    const i=Number(btn.dataset.clip),clip=clips[i];
    paint(btn.querySelector('canvas')!,clip.frames[Math.floor(clip.frames.length/2)],2,select('facing').value as ArtDirection,checked('empowered'));
    btn.onclick=()=>{clipIndex=i;resetFrame();$('poses').querySelectorAll('[data-clip]').forEach(b=>b.setAttribute('aria-pressed',String(b===btn)));renderPreview();};
  });
}
function renderPreview(){
  if(!catalog||mode!=='pose')return;
  const clip=clipsFor(hero)[clipIndex],frame=clip.frames[frameIndex];
  const cv=$<HTMLCanvasElement>('preview');paint(cv,frame,6,select('facing').value as ArtDirection,checked('empowered'));
  const compare=heroArtVersion(hero)==='v2'&&checked('compare');$('compare-stage').hidden=!compare;
  if(compare)paint($<HTMLCanvasElement>('compare-preview'),frame,6,select('facing').value as ArtDirection,checked('empowered'),hero,'v1');
  $('frame-label').textContent=clip.label+' · '+frame+' · '+(frameIndex+1)+' / '+clip.frames.length;
}
function animate(now:number){
  if(playing&&mode==='pose'&&catalog){
    const clip=clipsFor(hero)[clipIndex];elapsed+=Math.min(100,now-lastTime);
    const next=advanceClipFrame(frameIndex,elapsed,clip,Number(select('speed').value));
    elapsed-=next.consumed;if(next.frame!==frameIndex){frameIndex=next.frame;renderPreview();}
  }
  lastTime=now;requestAnimationFrame(animate);
}
function renderHero(){
  const def=catalog[hero],art=heroArtVersion(hero);$('hero-name').textContent=def.name+' · '+def.title+' · '+art.toUpperCase();
  $('art-version').textContent=art==='v2'?((hero==='vi'?viV2Ready():heroV2Ready(hero))?'V2 · 四方向 · '+heroV2CellSize(hero)+'px 原生帧':'V2 素材加载失败（V1 回退）'):'V1 · 原版';
  $('compare-option').hidden=art!=='v2';
  for(const option of Array.from(select('facing').options))if(option.value==='up'||option.value==='down')option.disabled=art!=='v2';
  if(select('facing').selectedOptions[0]?.disabled)select('facing').value='right';$('role').textContent=def.role;
  $('kit').innerHTML=(['P','Q','W','E','R'] as const).map(key=>{
    const s=def.skills[key];return `<article class="skill-card">${skillIcon(hero,key)} <strong>${key} · ${escapeHtml(s.name)}</strong><p>${escapeHtml(s.shortDesc)}</p></article>`;
  }).join('');
  renderReview();renderPoseCards();renderPreview();
}
function closeBattle(){battle?.remove();battle=null;}
function openBattle(){
  closeBattle();$('battle-status').textContent='正在启动当前英雄…';
  const iframe=document.createElement('iframe');battle=iframe;iframe.title='真实技能验收训练场';
  iframe.allowFullscreen=true;iframe.src='/index.html?artLab='+encodeURIComponent(hero)+'&color='+encodeURIComponent(color.id);
  $('battle-frame').appendChild(iframe);
}
function changeMode(next:'pose'|'battle'){
  if(mode===next)return;mode=next;
  $('pose-panel').hidden=next!=='pose';$('battle-panel').hidden=next!=='battle';
  $('pose-mode').setAttribute('aria-pressed',String(next==='pose'));$('battle-mode').setAttribute('aria-pressed',String(next==='battle'));
  if(next==='battle')openBattle();else{closeBattle();resetFrame();renderPreview();}
}
function initialize(msg:LobbyWelcomeMessage){
  catalog=msg.champions;colors=msg.availableColors;version=msg.version??'dev';color=colors.find(c=>c.id==='azure')??colors[0];
  const requested=new URLSearchParams(location.search).get('hero') as ChampionId|null;
  hero=requested&&catalog[requested]?requested:catalog.vi?'vi':Object.keys(catalog)[0] as ChampionId;select('facing').value=heroArtVersion(hero)==='v2'?'down':'right';
  $('connection').textContent='已连接 · v'+version+' · '+Object.keys(catalog).length+' 位英雄';
  select('color').innerHTML=colors.map(c=>`<option value="${escapeHtml(c.id)}">${escapeHtml(c.name)}</option>`).join('');
  select('color').value=color.id;
  select('color').onchange=()=>{color=colors.find(c=>c.id===select('color').value)!;renderRoster();renderPoseCards();renderPreview();if(mode==='battle')openBattle();};
  $('search').oninput=renderRoster;
  $('pose-mode').onclick=()=>changeMode('pose');$('battle-mode').onclick=()=>changeMode('battle');
  $('restart').onclick=openBattle;$('fullscreen').onclick=()=>{void $('battle-frame').requestFullscreen().catch(e=>{$('battle-status').textContent=String(e);});};
  for(const id of ['facing','empowered','compare'])$(id).onchange=()=>{renderPoseCards();renderPreview();};
  $('play').onclick=()=>{playing=!playing;$('play').textContent=playing?'暂停':'播放';lastTime=performance.now();};
  $('step').onclick=()=>{playing=false;$('play').textContent='播放';frameIndex=(frameIndex+1)%clipsFor(hero)[clipIndex].frames.length;elapsed=0;renderPreview();};
  $('notes').oninput=saveReview;
  $('export').onclick=()=>{
    const data=JSON.stringify({version,heroes:Object.fromEntries(Object.values(catalog).map(c=>[c.id,{name:c.name,artVersion:heroArtVersion(c.id),...(reviews[reviewId(c.id)]??{character:'pending',motion:'pending',skills:'pending',notes:'',version})}]))},null,2);
    const url=URL.createObjectURL(new Blob([data],{type:'application/json'}));const a=document.createElement('a');a.href=url;a.download='art-lab-review-'+version+'.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
  };
  window.addEventListener('message',event=>{
    if(event.origin===location.origin&&event.source===battle?.contentWindow&&event.data?.type==='art-lab-status'&&typeof event.data.text==='string')$('battle-status').textContent=event.data.text;
  });
  window.addEventListener('pagehide',closeBattle);
  resetFrame();renderRoster();renderHero();requestAnimationFrame(animate);
}
if(!import.meta.env.DEV||import.meta.env.VITE_ART_LAB!=='1'){
  $('connection').textContent='请通过 pnpm art:lab 启动独立验收环境。';
}else{
  const ws=new WebSocket('ws://'+location.host+'/art-lab-ws');
  let loaded=false;
  const timer=setTimeout(()=>{if(!loaded){$('connection').textContent='服务器连接超时，稍后刷新。';ws.close();}},5000);
  ws.onopen=()=>ws.send(JSON.stringify({type:'hello'}));
  ws.onmessage=event=>{
    try{const msg=JSON.parse(event.data);if(msg.type!=='lobby_welcome')return;loaded=true;clearTimeout(timer);void Promise.all([loadViV2Art(),loadHeroV2Art()]).then(()=>initialize(msg));ws.close();}catch(e){$('connection').textContent='加载失败：'+String(e);ws.close();}
  };
  ws.onerror=()=>{$('connection').textContent='独立服务器不可用，请确认 pnpm art:lab 已运行并刷新。';};
}
