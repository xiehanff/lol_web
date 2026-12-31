import {fullscreenButtonMarkup} from './gameFullscreen';
import {upgradeShortcutLabel} from './skillShortcuts.ts';
import {quickStartGuideMarkup} from './quickStartGuide.ts';
import type {ChampionId,ChampionMeta,OnlinePlayer,RoomMember,RoomState,RoomSummary,Team,ThemeColorDef} from './protocol';
import {summonSelectionMarkup,SUMMONER_CHOICES,spellIcon} from './summonerUi.ts';
import {joinableRoom,roomActions,roomStatusLabels} from './roomLobbyState.ts';

export interface LobbyViewModel {
  connStatus:'connected'|'connecting'|'disconnected';
  pingMs:number;
  serverVersion?:string;
  guideOpen?:boolean;
  reconnectNotice:boolean;
  guestId:string|null;
  username:string;
  nameDraft:string;
  serverUrl:string;
  roomNameDraft:string;
  rooms:RoomSummary[];
  onlinePlayers?:OnlinePlayer[];
  room:RoomState|null;
  catalog:Record<ChampionId,ChampionMeta>|null;
  colors:ThemeColorDef[];
  roleFilter:string;
  error:string;
  pending:string|null;
}

export function escapeHtml(value:unknown):string {
  return String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]??c));
}

const controlsDisabled=(v:boolean)=>v?'disabled':'';

function presenceMarkup(v:LobbyViewModel):string {
  const players=v.connStatus==='connected'?v.onlinePlayers:undefined;
  return `<section class="online-roster" aria-label="在线玩家">
    <h2>在线玩家${players?` <span>${players.length} 人</span>`:''}</h2>
    ${players?.length?`<ul>${players.map(p=>`<li data-online-player="${escapeHtml(p.guestId)}"><span class="online-dot"></span><span>${escapeHtml(p.username)}${p.guestId===v.guestId?'（我）':''}</span></li>`).join('')}</ul>`:
      `<p>${players?'暂无在线玩家':v.connStatus==='connected'?'等待服务器同步':'尚未连接服务器'}</p>`}
  </section>`;
}

function listMarkup(v:LobbyViewModel):string {
  const blocked=v.connStatus!=='connected'||!!v.pending;
  return `<section class="room-browser" aria-label="房间列表">
    ${presenceMarkup(v)}
    ${quickStartGuideMarkup(!!v.guideOpen)}
    <div class="training-entry"><div><strong>单人训练模式</strong><small>自由升级、无冷却、放置假人，不加入公开房间。</small></div><button class="pixel-btn gold" type="button" data-action="training" ${controlsDisabled(blocked)}>进入训练</button></div>
    <div class="room-list-heading"><div><h2>战斗房间 <span>${v.rooms.length}</span></h2><p>选择等待中的房间一起准备，或加入正在对战的房间。</p></div>
      <button class="pixel-btn secondary" data-action="refresh" type="button" ${controlsDisabled(blocked)}>刷新</button></div>
    <div class="room-list">
    ${v.rooms.length?v.rooms.map(room=>`
      <div class="room-list-row" data-room-list-id="${escapeHtml(room.id)}">
        <div><strong class="room-list-name">${escapeHtml(room.name)}</strong><small> 房间 ${escapeHtml(room.id)}</small></div>
        <span class="room-state-pill ${room.status}">${roomStatusLabels[room.status]}</span>
        <div class="room-count"><strong>${room.memberCount}/${room.maxMembers}</strong><small>在线 ${room.connectedCount} · 对战 ${room.playingCount}</small></div>
        <button class="pixel-btn ${room.status==='playing'?'gold':'secondary'}" data-action="join" data-room-id="${escapeHtml(room.id)}" type="button" ${controlsDisabled(blocked||!joinableRoom(room))}>
          ${room.status==='playing'&&room.canResume?'继续对战':room.status==='ended'?'已结束':room.memberCount>=room.maxMembers?'已满':room.status==='playing'?'加入对战':'加入房间'}
        </button>
      </div>`).join(''):'<div class="room-empty">还没有战斗房间。创建一个房间，邀请朋友从列表加入。</div>'}
    </div>
    <div class="room-create"><label for="lb-room-name">创建新房间</label><input id="lb-room-name" class="pixel-input" maxlength="24" placeholder="房间名称（可留空）" value="${escapeHtml(v.roomNameDraft)}">
      <button class="pixel-btn gold" data-action="create" type="button" ${controlsDisabled(blocked)}>创建房间</button></div>
  </section>`;
}

function teamMembers(v:LobbyViewModel,room:RoomState,team:Team):string {
  const members=room.members.filter(m=>m.team===team);
  return `<section class="room-team ${team}" aria-label="${team==='blue'?'蓝方':'红方'}成员">
    <h3>${team==='blue'?'蓝方':'红方'} · ${members.length} 人</h3>
    ${members.map(member=>{
      const champion=v.catalog?.[member.championId];
      const color=team==='blue'?'#3b82f6':'#ef4444';
      return `<div class="room-member ${member.guestId===v.guestId?'mine':''}" data-member="${escapeHtml(member.guestId)}">
        <span class="swatch-dot" style="background:${color}"></span>
        <div class="room-member-info"><strong>${escapeHtml(member.username)}${member.guestId===v.guestId?'<small>（我）</small>':''}</strong>
          <small>${escapeHtml(champion?.name??member.championId)}${member.guestId===room.hostId?' · 房主':''}</small></div>
        <div class="room-member-spells">${member.summoners.map(id=>SUMMONER_CHOICES[id]?`<span title="${SUMMONER_CHOICES[id].name}">${spellIcon(id)}</span>`:'').join('')}</div>
        <span class="room-ready ${member.connected&&(member.ready||member.playerId)?'yes':''}">${!member.connected?'离线':member.playerId?'对战中':room.status==='playing'?'选择中':member.ready?'已准备':'未准备'}</span>
      </div>`;
    }).join('')||'<div class="room-team-empty">等待玩家加入</div>'}
  </section>`;
}

function draftMarkup(v:LobbyViewModel,me:RoomMember,configurable:boolean):string{
  const available=v.catalog?Object.keys(v.catalog) as ChampionId[]:[];
  const roles=['全部','射手','战士','法师','刺客','坦克'];
  const ids=available.filter(id=>v.roleFilter==='全部'||v.catalog![id].role.includes(v.roleFilter));
  const selected=v.catalog?.[me.championId];
  const locked=!configurable||!!v.pending;
  return `
    <div class="room-draft-heading"><div><h3>我的对战配置</h3><p>${locked?'准备完成后不可修改；取消准备即可继续选择。':'选择阵营、英雄和召唤师技能。'}</p></div>
      <div class="team-selector">
        ${(['blue','red'] as const).map(team=>`<button type="button" class="team-btn ${team} ${me.team===team?'selected':''}" data-action="team" data-team="${team}" ${controlsDisabled(locked)}>${team==='blue'?'蓝方（左）':'红方（右）'}</button>`).join('')}
      </div></div>
    <div class="roster-filters"><span class="roster-count">${v.roleFilter==='全部'?`全部英雄 ${available.length} 位`:`${escapeHtml(v.roleFilter)} ${ids.length} / ${available.length} 位`}</span>${roles.map(role=>`<button type="button" class="roster-filter ${v.roleFilter===role?'selected':''}" data-action="role" data-role="${role}" aria-pressed="${v.roleFilter===role}">${role}</button>`).join('')}<small class="roster-scroll-hint">向下滑动页面浏览完整配置</small></div>
    <div class="champ-grid" aria-label="英雄列表">${ids.map(id=>{
      const m=v.catalog![id],chosen=me.championId===id;
      return `<button type="button" class="champ-card ${chosen?'selected':''}" data-action="champion" data-champ="${id}" title="${escapeHtml(m.title+' · '+m.role+' · 射程 '+m.range)}" aria-pressed="${chosen}" ${controlsDisabled(locked)}>
        <div class="champ-top"><canvas class="champ-preview" data-preview="${id}" width="72" height="72"></canvas>
        <div><div class="champ-name">${escapeHtml(m.name)}</div><div class="champ-role">${escapeHtml(m.role.split('/')[0].trim())}</div><div class="champ-range">射程 ${m.range}</div></div></div>
      </button>`;
    }).join('')}</div>
    ${selected?`<section class="selected-kit" aria-label="所选英雄技能"><div class="selected-kit-heading"><strong>${escapeHtml(selected.name)} · ${escapeHtml(selected.title)}</strong><span>${escapeHtml(selected.role)} · 射程 ${selected.range}</span></div>${(['P','Q','W','E','R'] as const).map(key=>{const s=selected.skills[key];return `<div class="kit-skill"><strong class="skill-tag">${key==='P'?'被动':key} · ${escapeHtml(s.name)}</strong><span>${escapeHtml(s.shortDesc)}</span></div>`;}).join('')}</section>`:''}
    <fieldset class="summoner-fieldset" ${controlsDisabled(locked)}>${summonSelectionMarkup(me.summoners)}</fieldset>
`;
}

function roomMarkup(v:LobbyViewModel,room:RoomState):string{
  const a=roomActions(room,v.guestId),blocked=v.connStatus!=='connected'||!!v.pending;
  return `
    <section aria-label="当前房间" class="room-current">
      <div class="room-current-heading"><div><div class="room-subheading">房间 ${escapeHtml(room.id)} · ${room.members.length}/${room.maxMembers}</div><h2>${escapeHtml(room.name)} <span class="room-state-pill ${room.status}">${roomStatusLabels[room.status]}</span></h2></div>
        <button class="pixel-btn secondary" type="button" data-action="leave" ${controlsDisabled(blocked)}>${a.host&&a.waiting?'解散房间':'返回大厅'}</button></div>
      <div class="room-teams">${teamMembers(v,room,'blue')}${teamMembers(v,room,'red')}</div>
      ${a.me?draftMarkup(v,a.me,a.canConfig&&!blocked):'<div class="room-empty">正在同步房间成员…</div>'}
      <div class="room-start-footer">
        ${a.waiting&&room.training?`<div><strong>单人训练</strong><p>选择英雄与召唤师技能后直接开始，无需准备。</p></div><button class="pixel-btn gold" data-action="start" data-auto-fullscreen type="button" ${controlsDisabled(blocked||!a.canStart)}>开始训练</button>`:
        a.waiting?`<div><strong>${a.allReady?'所有玩家已准备':a.me?.ready?'等待其他玩家准备':'选择配置后点击准备'}</strong><p>只有房主可以在所有玩家准备完成后开局。</p></div>
          <div class="room-action-buttons"><button class="pixel-btn ${a.me?.ready?'secondary':'gold'}" data-action="ready" ${a.me?.ready?'':'data-auto-fullscreen'} type="button" ${controlsDisabled(blocked||!a.canReady)}>${a.me?.ready?'取消准备':'准备'}</button>
          ${a.host?`<button class="pixel-btn gold" data-action="start" data-auto-fullscreen type="button" ${controlsDisabled(blocked||!a.canStart)}>开始对战</button>`:''}</div>`:
          a.late?`<div><strong>房间正在对战</strong><p>你可以先选边和英雄，再加入当前战斗。</p></div><button class="pixel-btn gold" data-action="enter" data-auto-fullscreen type="button" ${controlsDisabled(blocked||!a.canEnter)}>确认进入战斗</button>`:
          '<div><strong>正在同步对战信息</strong><p>请等待服务器恢复你的战斗连接。</p></div>'}
      </div>
    </section>`;
}

export function lobbyMarkup(v:LobbyViewModel):string {
  const connected=v.connStatus==='connected';
  const clientVersion=import.meta.env?.VITE_GAME_VERSION as string|undefined;
  const version=clientVersion??v.serverVersion;
  const versionMismatch=!!clientVersion&&!!v.serverVersion&&clientVersion!==v.serverVersion;
  const label=connected?'已连接服务器':v.connStatus==='connecting'?'正在连接…':'未连接';
  return `<div class="lobby-card room-lobby-card">
    <div class="lobby-header"><div><div class="lobby-title">嚎哭深渊 · 像素大乱斗</div><div class="lobby-sub">游客大厅 · 多房间联机${version?' · v'+escapeHtml(version):''}</div></div>
      <div class="lobby-header-tools"><a class="pixel-btn secondary repository-link" href="https://github.com/xiehanff/lol_web" target="_blank" rel="noopener noreferrer" title="在新标签页查看 GitHub 仓库"><svg aria-hidden="true" viewBox="0 0 24 24" fill="currentColor"><path d="M12 .75a11.25 11.25 0 0 0-3.56 21.92c.56.1.77-.24.77-.54v-2.1c-3.13.68-3.79-1.33-3.79-1.33-.51-1.3-1.25-1.65-1.25-1.65-1.02-.7.08-.68.08-.68 1.13.08 1.72 1.16 1.72 1.16 1 1.72 2.63 1.22 3.27.93.1-.73.39-1.22.71-1.5-2.5-.28-5.13-1.25-5.13-5.56 0-1.23.44-2.24 1.16-3.03-.12-.28-.5-1.43.11-2.98 0 0 .95-.3 3.09 1.16a10.75 10.75 0 0 1 5.63 0c2.15-1.46 3.09-1.16 3.09-1.16.62 1.55.23 2.7.12 2.98.72.79 1.15 1.8 1.15 3.03 0 4.32-2.63 5.27-5.14 5.55.4.35.76 1.03.76 2.08v3.1c0 .3.2.65.77.54A11.25 11.25 0 0 0 12 .75Z"/></svg>GitHub 仓库</a>${fullscreenButtonMarkup('pixel-btn secondary')}<div class="status-badge"><span class="status-dot ${v.connStatus}"></span><span>${label}${connected?' · '+v.pingMs+' ms':''}</span></div></div></div>
    ${versionMismatch?`<div class="reconnect-notice" role="status">服务器 v${escapeHtml(v.serverVersion)}，当前网页 v${escapeHtml(clientVersion)}。建议刷新网页后再对战。</div>`:''}
    ${v.reconnectNotice?`<div class="reconnect-notice" role="status">${connected?'已恢复连接，正在同步房间。':'与服务器断开，正在尝试重连，房间状态以服务器为准。'}</div>`:''}
    <div class="room-identity-fields">
      <div class="field-group"><label for="lb-username">游戏昵称 ${v.username?'· '+escapeHtml(v.username):''}</label><div class="room-inline-field"><input id="lb-username" class="pixel-input" maxlength="14" value="${escapeHtml(v.nameDraft)}" placeholder="输入昵称" ${controlsDisabled(!connected)}>
      <button class="pixel-btn secondary" type="button" data-action="rename" ${controlsDisabled(!connected||!v.nameDraft.trim()||v.nameDraft.trim()===v.username)}>保存</button></div></div>
      <div class="field-group"><label for="lb-url">服务器地址（局域网填主机 IP）</label><div class="room-inline-field"><input id="lb-url" class="pixel-input" value="${escapeHtml(v.serverUrl)}" placeholder="ws://192.168.x.x:3001"><button data-action="reconnect" class="pixel-btn secondary" type="button">重连</button></div></div>
    </div>
    ${v.error?`<div class="room-error" role="alert">${escapeHtml(v.error)}</div>`:''}
    ${v.room?roomMarkup(v,v.room):listMarkup(v)}
    <div class="room-control-hint">左键/右键移动或攻击（单指/双指点击） · A+左键攻击移动 · Q/W/E/R 施法 · D/F 召唤师技能 · ${upgradeShortcutLabel()} 升级技能 · Space 居中视角 · Tab 记分板</div>
  </div>`;
}
