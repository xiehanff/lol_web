import {
  CHAMPION_META,
  type ChampionId,
  type KillFeedEvent,
  type LobbyPlayerDTO,
  type SkillKey,
  type SnapshotMessage,
  type SnapshotPlayer,
  type Team,
  type ThemeColorDef,
} from './protocol';
import { getChampionSprite } from './sprites';
import { updateHudDom } from './hudDom';
import { skillIcon } from './skillIcons';

export interface HudCallbacks {
  onConnectUrl: (url: string) => void;
  onSelectColor: (colorId: string) => void;
  onJoin: (data: {
    username: string;
    championId: ChampionId;
    team: 'auto' | Team;
    preferredColorId: string;
  }) => void;
  onSkillClick: (skill: SkillKey) => void;
  onLevelUp: (skill: SkillKey) => void;
  onHoverSkillRange: (skill: SkillKey | null) => void;
  onToggleMute: () => void;
  onToggleCamLock: () => void;
  onRematch: () => void;
}

export class HudManager {
  private root: HTMLElement;
  private cb: HudCallbacks;

  private mode: 'lobby' | 'playing' = 'lobby';
  private connStatus: 'connecting' | 'connected' | 'disconnected' = 'disconnected';
  private pingMs = 0;
  private serverUrl = '';

  private username = `召唤师${Math.floor(Math.random() * 900 + 100)}`;
  private selectedChamp: ChampionId = 'vayne';
  private selectedTeam: 'auto' | Team = 'auto';
  private selectedColorId = '';
  private availableColors: ThemeColorDef[] = [];
  private usedColorIds = new Set<string>();
  private lobbyPlayers: LobbyPlayerDTO[] = [];
  private myPlayerId: string | null = null;

  private scoreboardVisible = false;
  private helpVisible = false;
  private muted = false;
  private camLocked = true;
  private hoveredSkill: 'P' | SkillKey | null = null;
  private killFeed: (KillFeedEvent & { expireAt: number })[] = [];

  private lobbyEl: HTMLDivElement;
  private gameEl: HTMLDivElement;
  private scoreboardEl: HTMLDivElement;
  private tooltipEl: HTMLDivElement;
  private endEl: HTMLDivElement;
  private lastHudUpdate = 0;
  private pointerX = -1;
  private pointerY = -1;

  constructor(root: HTMLElement, defaultUrl: string, cb: HudCallbacks) {
    this.root = root;
    this.serverUrl = defaultUrl;
    this.cb = cb;

    this.lobbyEl = document.createElement('div');
    this.gameEl = document.createElement('div');
    this.scoreboardEl = document.createElement('div');
    this.tooltipEl = document.createElement('div');
    this.endEl = document.createElement('div');

    this.gameEl.style.display = 'none';
    this.scoreboardEl.style.display = 'none';
    this.tooltipEl.style.display = 'none';
    this.endEl.style.display = 'none';

    this.root.append(this.lobbyEl, this.gameEl, this.tooltipEl, this.scoreboardEl, this.endEl);
    // Delegate clicks once so persistent controls do not accumulate listeners.
    this.gameEl.addEventListener('click', (event) => {
      const target = event.target instanceof Element
        ? event.target.closest<HTMLElement>('[data-lvl], [data-skill], #btn-cam, #btn-mute, #btn-help')
        : null;
      if (!target) return;
      if (target.dataset.lvl) {
        if (target.getAttribute('aria-disabled') !== 'true') this.cb.onLevelUp(target.dataset.lvl as SkillKey);
        return;
      }
      else if (target.dataset.skill) this.cb.onSkillClick(target.dataset.skill as SkillKey);
      else if (target.id === 'btn-cam') this.cb.onToggleCamLock();
      else if (target.id === 'btn-mute') this.cb.onToggleMute();
      else if (target.id === 'btn-help') this.helpVisible = !this.helpVisible;
    });
    window.addEventListener('pointermove', e => {this.pointerX=e.clientX;this.pointerY=e.clientY;});
    this.renderLobby();
  }

  setConnectionStatus(status: 'connecting' | 'connected' | 'disconnected'): void {
    this.connStatus = status;
    if (this.mode === 'lobby') this.renderLobby();
  }

  setPing(ms: number): void {
    this.pingMs = ms;
  }

  setCamLocked(locked: boolean): void {
    this.camLocked = locked;
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
  }

  setScoreboardVisible(visible: boolean): void {
    this.scoreboardVisible = visible;
    this.scoreboardEl.style.display = visible && this.mode === 'playing' ? 'flex' : 'none';
  }

  onWelcome(
    playerId: string,
    assignedColor: ThemeColorDef,
    availableColors: ThemeColorDef[],
    lobbyPlayers: LobbyPlayerDTO[],
    usedColorIds: string[]
  ): void {
    this.myPlayerId = playerId;
    this.availableColors = availableColors;
    this.selectedColorId = assignedColor.id;
    this.lobbyPlayers = lobbyPlayers;
    this.usedColorIds = new Set(usedColorIds);
    this.renderLobby();
  }

  onLobbyUpdate(players: LobbyPlayerDTO[], usedColorIds: string[]): void {
    this.lobbyPlayers = players;
    this.usedColorIds = new Set(usedColorIds);
    const mine = players.find((p) => p.id === this.myPlayerId);
    if (mine) this.selectedColorId = mine.themeColor.id;
    if (this.mode === 'lobby') this.renderLobby();
  }

  enterGame(): void {
    this.mode = 'playing';
    this.lobbyEl.style.display = 'none';
    this.gameEl.style.display = 'block';
  }

  addKillFeed(evt: KillFeedEvent): void {
    this.killFeed.unshift({ ...evt, expireAt: performance.now() + 6500 });
    if (this.killFeed.length > 5) this.killFeed.length = 5;
  }

  private getCurrentColorObj(): ThemeColorDef {
    return (
      this.availableColors.find((c) => c.id === this.selectedColorId) ?? {
        id: 'azure',
        name: '蔚蓝',
        hex: '#3b82f6',
        light: '#93c5fd',
        dark: '#1e40af',
      }
    );
  }

  private renderLobby(): void {
    const activeColor = this.getCurrentColorObj();
    const statusLabel =
      this.connStatus === 'connected'
        ? '已连接服务器'
        : this.connStatus === 'connecting'
          ? '正在连接...'
          : '未连接';

    const champIds: ChampionId[] = ['vayne', 'malphite', 'vi'];

    this.lobbyEl.className = 'lobby-overlay';
    this.lobbyEl.innerHTML = `
      <div class="lobby-card">
        <div class="lobby-header">
          <div>
            <div class="lobby-title">嚎哭深渊 · 像素大乱斗</div>
            <div class="lobby-sub">无装备像素技能对战 · 每位玩家独立主题色区分同英雄</div>
          </div>
          <div class="status-badge">
            <span class="status-dot ${this.connStatus}"></span>
            <span>${statusLabel}</span>
          </div>
        </div>

        <div class="lobby-row">
          <div class="field-group">
            <label>你的游戏 ID (显示在头顶)</label>
            <input id="lb-username" class="pixel-input" maxlength="14" value="${this.escapeAttr(this.username)}" placeholder="输入昵称" />
          </div>
          <div class="field-group">
            <label>服务器地址 (局域网对战填主机 IP)</label>
            <input id="lb-url" class="pixel-input" value="${this.escapeAttr(this.serverUrl)}" placeholder="ws://192.168.x.x:3001" />
          </div>
          <button id="lb-reconnect" class="pixel-btn secondary" type="button">重连服务器</button>
        </div>

        <div class="champ-grid">
          ${champIds
            .map((cid) => {
              const m = CHAMPION_META[cid];
              const sel = this.selectedChamp === cid ? 'selected' : '';
              return `
                <div class="champ-card ${sel}" data-champ="${cid}">
                  <div class="champ-top">
                    <canvas class="champ-preview" data-preview="${cid}" width="72" height="72"></canvas>
                    <div>
                      <div class="champ-name">${m.name}</div>
                      <div class="champ-role">${m.title} · ${m.role}</div>
                      <div class="champ-role">射程: ${m.range}</div>
                    </div>
                  </div>
                  <div class="champ-skills">
                    <div><span class="skill-tag">被动</span>${m.skills.P.shortDesc}</div>
                    <div><span class="skill-tag">Q</span>${m.skills.Q.shortDesc}</div>
                    <div><span class="skill-tag">W</span>${m.skills.W.shortDesc}</div>
                    <div><span class="skill-tag">E</span>${m.skills.E.shortDesc}</div>
                    <div><span class="skill-tag">R</span>${m.skills.R.shortDesc}</div>
                  </div>
                </div>
              `;
            })
            .join('')}
        </div>

        <div class="lobby-bottom-grid">
          <div>
            <div class="field-group">
              <label>选择主题色 (当前: <strong style="color:${activeColor.hex}">${activeColor.name}</strong>，同局玩家绝不重复)</label>
              <div class="color-palette">
                ${this.availableColors
                  .map((c) => {
                    const isMine = c.id === this.selectedColorId;
                    const takenByOther = this.usedColorIds.has(c.id) && !isMine;
                    return `<div class="color-swatch ${isMine ? 'selected' : ''} ${takenByOther ? 'taken' : ''}" data-color="${c.id}" title="${c.name}${takenByOther ? ' (已被占用)' : ''}" style="background:${c.hex}"></div>`;
                  })
                  .join('')}
              </div>
            </div>
            <div class="field-group" style="margin-top:8px;">
              <label>选择阵营</label>
              <div class="team-selector">
                <button class="team-btn auto ${this.selectedTeam === 'auto' ? 'selected' : ''}" data-team="auto" type="button">自动分配</button>
                <button class="team-btn blue ${this.selectedTeam === 'blue' ? 'selected' : ''}" data-team="blue" type="button">蓝方 (左)</button>
                <button class="team-btn red ${this.selectedTeam === 'red' ? 'selected' : ''}" data-team="red" type="button">红方 (右)</button>
              </div>
            </div>
          </div>

          <div class="field-group">
            <label>当前在线玩家 (${this.lobbyPlayers.length})</label>
            <div class="online-list">
              ${
                this.lobbyPlayers.length === 0
                  ? '<div style="color:#64748b">暂无玩家连接</div>'
                  : this.lobbyPlayers
                      .map(
                        (p) => `
                  <div class="online-item">
                    <span class="swatch-dot" style="background:${p.themeColor.hex}"></span>
                    <strong style="color:${p.themeColor.light}">${this.escapeHtml(p.username)}</strong>
                    <span style="color:#94a3b8">· ${p.championName}</span>
                    <span style="margin-left:auto;color:${p.team === 'blue' ? '#60a5fa' : '#f87171'};font-size:11px">${p.joined ? (p.team === 'blue' ? '蓝队' : '红队') + ' 对战中' : '准备中'}</span>
                  </div>
                `
                      )
                      .join('')
              }
            </div>
          </div>
        </div>

        <div class="lobby-actions">
          <div style="font-size:12px;color:#94a3b8">
            操作: 右键移动/攻击 · A+左键攻击移动 · Q/W/E/R 施法 · Ctrl+技能键升级 · Space 居中视角 · Tab 记分板
          </div>
          <button id="lb-join" class="pixel-btn gold" type="button" ${this.connStatus !== 'connected' ? 'disabled' : ''}>
            进入嚎哭深渊
          </button>
        </div>
      </div>
    `;

    // Render live palette-swapped pixel sprites in champion cards
    this.lobbyEl.querySelectorAll<HTMLCanvasElement>('canvas[data-preview]').forEach((cv) => {
      const cid = cv.dataset.preview as ChampionId;
      const ctx = cv.getContext('2d')!;
      ctx.imageSmoothingEnabled = false;
      ctx.clearRect(0, 0, cv.width, cv.height);
      const sp = getChampionSprite(cid, activeColor, 'idle', false, 2);
      ctx.drawImage(sp, (cv.width - sp.width) / 2, (cv.height - sp.height) / 2 + 2);
    });

    // Bind events
    const userInput = this.lobbyEl.querySelector<HTMLInputElement>('#lb-username');
    userInput?.addEventListener('input', () => {
      this.username = userInput.value;
    });

    const urlInput = this.lobbyEl.querySelector<HTMLInputElement>('#lb-url');
    urlInput?.addEventListener('input', () => {
      this.serverUrl = urlInput.value;
    });

    this.lobbyEl.querySelector('#lb-reconnect')?.addEventListener('click', () => {
      this.cb.onConnectUrl(this.serverUrl.trim());
    });

    this.lobbyEl.querySelectorAll<HTMLElement>('.champ-card').forEach((card) => {
      card.addEventListener('click', () => {
        this.selectedChamp = card.dataset.champ as ChampionId;
        this.renderLobby();
      });
    });

    this.lobbyEl.querySelectorAll<HTMLElement>('.color-swatch').forEach((sw) => {
      sw.addEventListener('click', () => {
        if (sw.classList.contains('taken')) return;
        const cid = sw.dataset.color!;
        this.selectedColorId = cid;
        this.cb.onSelectColor(cid);
        this.renderLobby();
      });
    });

    this.lobbyEl.querySelectorAll<HTMLElement>('.team-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.selectedTeam = btn.dataset.team as 'auto' | Team;
        this.renderLobby();
      });
    });

    this.lobbyEl.querySelector('#lb-join')?.addEventListener('click', () => {
      this.cb.onJoin({
        username: this.username.trim() || '召唤师',
        championId: this.selectedChamp,
        team: this.selectedTeam,
        preferredColorId: this.selectedColorId,
      });
    });
  }

  updateGameHud(snap: SnapshotMessage, localPlayer: SnapshotPlayer | null): void {
    if (this.mode !== 'playing') return;
    const now = performance.now();
    // Throttle DOM updates to ~15Hz for silky 60fps canvas rendering
    if (now - this.lastHudUpdate < 65) return;
    this.lastHudUpdate = now;

    this.killFeed = this.killFeed.filter((k) => k.expireAt > now);

    const mins = Math.floor(snap.time / 60);
    const secs = Math.floor(snap.time % 60);
    const timeStr = `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;

    let bottomHtml = '';
    if (localPlayer) {
      const meta = CHAMPION_META[localPlayer.championId];
      const hpPct = Math.max(0, Math.min(100, (localPlayer.hp / Math.max(1, localPlayer.maxHp)) * 100));
      const shPct = Math.max(0, Math.min(100 - hpPct, (localPlayer.shield / Math.max(1, localPlayer.maxHp)) * 100));
      const mpPct = Math.max(0, Math.min(100, (localPlayer.mp / Math.max(1, localPlayer.maxMp)) * 100));
      const xpPct =
        localPlayer.xpToNext > 0
          ? Math.max(0, Math.min(100, (localPlayer.xp / localPlayer.xpToNext) * 100))
          : 100;

      const skills: SkillKey[] = ['Q', 'W', 'E', 'R'];

      bottomHtml = `
        <div class="bottom-hud">
          <div class="portrait-box" style="border-color:${localPlayer.themeColor.hex}">
            <canvas id="hud-portrait" class="portrait-canvas" width="72" height="72"></canvas>
            <div class="lv-pill">${localPlayer.level}</div>
          </div>

          <div class="stats-mini">
            <span>攻 <strong>${localPlayer.stats.ad}</strong></span>
            <span>甲 <strong>${localPlayer.stats.armor}</strong></span>
            <span>速 <strong>${localPlayer.stats.as.toFixed(2)}</strong></span>
            <span>抗 <strong>${localPlayer.stats.mr}</strong></span>
            <span>移 <strong>${localPlayer.stats.ms}</strong></span>
            <span>距 <strong>${localPlayer.stats.range}</strong></span>
          </div>

          <div class="hud-center">
            <div class="hud-identity">
              <div>
                <span class="swatch-dot" style="background:${localPlayer.themeColor.hex};vertical-align:middle;margin-right:4px"></span>
                <strong style="color:${localPlayer.themeColor.light}">${this.escapeHtml(localPlayer.username)}</strong>
                <span style="color:#cbd5e1"> · ${localPlayer.championName}</span>
              </div>
              <div style="color:#fde047;font-weight:700">
                ${localPlayer.kills} / ${localPlayer.deaths} / ${localPlayer.assists} &nbsp; CS ${localPlayer.cs}
              </div>
            </div>

            <div class="skill-row">
              <div class="skill-point-label">点数 <strong>${localPlayer.skillPoints}</strong></div>
              <div class="skill-slot passive" data-tip="P">
                <div class="skill-key">P</div>
                ${skillIcon(localPlayer.championId, 'P')}
                <div class="skill-name-mini">${meta.skills.P.name.slice(0, 2)}</div>
                ${
                  localPlayer.skills.passiveCd > 0 && !localPlayer.skills.passiveActive
                    ? `<div class="skill-cd-overlay" style="font-size:12px">${Math.ceil(localPlayer.skills.passiveCd)}</div>`
                    : ''
                }
              </div>
              ${skills
                .map((sk) => {
                  const st = localPlayer.skills[sk];
                  const sm = meta.skills[sk];
                  const locked = st.rank <= 0;
                  const onCd = sk === 'E' && localPlayer.championId === 'vi' ? (st.charges ?? 0) <= 0 : st.cd > 0;
                  const noMana = !locked && localPlayer.mp < st.manaCost;
                  const glow = st.active ? 'active-glow' : '';
                  return `
                    <div class="skill-slot ${locked ? 'locked' : ''} ${noMana ? 'nomana' : ''} ${glow}" data-skill="${sk}" data-tip="${sk}">
                      <button class="lvl-up-btn" data-lvl="${sk}" aria-label="升级 ${sk}" aria-disabled="${!st.canLevelUp}" type="button" ${st.canLevelUp ? '' : 'disabled'}>＋</button>
                      <div class="skill-key">${sk}</div>
                      ${skillIcon(localPlayer.championId, sk)}
                      <div class="skill-name-mini">${sm.name.slice(0, 2)}</div>
                      ${st.maxCharges ? `<div class="skill-charges">${st.charges ?? 0}</div>` : ''}
                      ${onCd ? `<div class="skill-cd-overlay">${st.cd > 1 ? Math.ceil(st.cd) : st.cd.toFixed(1)}</div>` : st.waitingConsume ? '<div class="skill-empower-tag">强化</div>' : ''}
                      <div class="skill-pips">
                        ${Array.from({ length: sk === 'R' ? 3 : 5 })
                          .map((_, i) => `<span class="skill-pip ${i < st.rank ? 'filled' : ''}"></span>`)
                          .join('')}
                      </div>
                    </div>
                  `;
                })
                .join('')}
            </div>

            <div class="bars-wrap">
              <div class="bar-track">
                <div class="bar-fill hp" style="width:${hpPct}%"></div>
                ${shPct > 0 ? `<div class="bar-fill shield" style="left:${hpPct}%;width:${shPct}%"></div>` : ''}
                <div class="bar-label">${localPlayer.hp}${localPlayer.shield > 0 ? ` (+${localPlayer.shield})` : ''} / ${localPlayer.maxHp}</div>
              </div>
              <div class="bar-track mp">
                <div class="bar-fill mp" style="width:${mpPct}%"></div>
                <div class="bar-label">${localPlayer.mp} / ${localPlayer.maxMp}</div>
              </div>
              <div class="bar-track xp">
                <div class="bar-fill xp" style="width:${xpPct}%"></div>
              </div>
            </div>
          </div>
        </div>
      `;
    }

    const deathHtml =
      localPlayer && !localPlayer.alive
        ? `<div class="death-banner">阵亡 · ${localPlayer.respawnIn.toFixed(1)} 秒后复活</div>`
        : '';

    const helpHtml = this.helpVisible
      ? `<div class="help-popover">
          <div><strong>右键</strong>：移动 / 锁定攻击</div>
          <div><strong>A + 左键</strong>：攻击移动</div>
          <div><strong>S</strong>：停止当前动作</div>
          <div><strong>Q / W / E / R</strong>：快速施放技能</div>
          <div><strong>Shift + Q/W/E/R</strong>：预瞄，左键确认，右键取消</div>
          <div><strong>蔚 Q</strong>：按住蓄力松开 / 点按两次</div>
          <div><strong>Ctrl + Q/W/E/R</strong>：升级技能</div>
          <div><strong>Space</strong>：居中视角 · <strong>Y</strong>：锁定/解锁</div>
          <div><strong>Tab</strong>：查看记分板</div>
        </div>`
      : '';

    updateHudDom(this.gameEl, `
      <div class="top-bar">
        <span class="score-blue">${snap.blueKills}</span>
        <span class="match-time">${timeStr}</span>
        <span class="score-red">${snap.redKills}</span>
        <span style="color:#94a3b8;font-size:11px">${this.pingMs} ms</span>
      </div>
      <div class="top-right-tools">
        <button id="btn-cam" class="mini-btn" type="button">${this.camLocked ? '视角:锁定(Y)' : '视角:自由(Y)'}</button>
        <button id="btn-mute" class="mini-btn" type="button">${this.muted ? '静音' : '音效'}</button>
        <button id="btn-help" class="mini-btn" type="button">操作?</button>
      </div>
      ${helpHtml}
      <div class="kill-feed">
        ${this.killFeed
          .map(
            (k) => `
          <div class="kill-item">
            <span class="swatch-dot" style="background:${k.killerColor}"></span>
            <strong style="color:${k.killerTeam === 'blue' ? '#93c5fd' : k.killerTeam === 'red' ? '#fca5a5' : '#cbd5e1'}">${this.escapeHtml(k.killerName)}${k.killerChamp ? `(${k.killerChamp})` : ''}</strong>
            <span style="color:#fbbf24">击杀了</span>
            <span class="swatch-dot" style="background:${k.victimColor}"></span>
            <strong style="color:${k.victimTeam === 'blue' ? '#93c5fd' : '#fca5a5'}">${this.escapeHtml(k.victimName)}(${k.victimChamp})</strong>
          </div>
        `
          )
          .join('')}
      </div>
      ${deathHtml}
      ${bottomHtml}
    `);

    // Draw portrait sprite
    if (localPlayer) {
      const pc = this.gameEl.querySelector<HTMLCanvasElement>('#hud-portrait');
      if (pc) {
        const pctx = pc.getContext('2d')!;
        pctx.imageSmoothingEnabled = false;
        pctx.clearRect(0, 0, pc.width, pc.height);
        const sp = getChampionSprite(localPlayer.championId, localPlayer.themeColor, 'idle', false, 2);
        pctx.drawImage(sp, (pc.width - sp.width) / 2, (pc.height - sp.height) / 2 + 2);
      }
    }

    const hovered = document.elementFromPoint(this.pointerX,this.pointerY)?.closest<HTMLElement>('[data-tip]');
    this.hoveredSkill = hovered?.dataset.tip as ('P'|SkillKey|undefined) ?? null;
    this.cb.onHoverSkillRange(this.hoveredSkill && this.hoveredSkill !== 'P' ? this.hoveredSkill : null);
    if(this.hoveredSkill&&localPlayer)this.renderTooltip(localPlayer,this.hoveredSkill);
    else this.tooltipEl.style.display='none';

    // Scoreboard
    if (this.scoreboardVisible) {
      const playersSorted = [...snap.players].sort((a, b) => {
        if (a.team !== b.team) return a.team === 'blue' ? -1 : 1;
        return b.kills - a.kills;
      });
      this.scoreboardEl.className = 'scoreboard-overlay';
      this.scoreboardEl.innerHTML = `
        <div class="scoreboard-card">
          <div style="display:flex;justify-content:space-between;align-items:center">
            <strong>嚎哭深渊 · 战绩统计</strong>
            <span style="font-size:12px;color:#94a3b8">蓝 ${snap.blueKills} : ${snap.redKills} 红</span>
          </div>
          <table class="sb-table">
            <thead>
              <tr><th>队伍</th><th>玩家 ID</th><th>英雄</th><th>等级</th><th>K / D / A</th><th>补兵</th><th>英雄伤害</th></tr>
            </thead>
            <tbody>
              ${playersSorted
                .map(
                  (p) => `
                <tr>
                  <td style="color:${p.team === 'blue' ? '#60a5fa' : '#f87171'};font-weight:700">${p.team === 'blue' ? '蓝方' : '红方'}</td>
                  <td><span class="swatch-dot" style="background:${p.themeColor.hex};vertical-align:middle;margin-right:6px"></span><strong>${this.escapeHtml(p.username)}</strong></td>
                  <td>${p.championName}</td>
                  <td>Lv.${p.level}</td>
                  <td>${p.kills} / ${p.deaths} / ${p.assists}</td>
                  <td>${p.cs}</td>
                  <td>${p.damageDealt}</td>
                </tr>
              `
                )
                .join('')}
            </tbody>
          </table>
        </div>
      `;
    }

    // Match End banner
    if (snap.matchState === 'ended' && snap.winner) {
      const won = localPlayer ? localPlayer.team === snap.winner : false;
      this.endEl.style.display = 'flex';
      this.endEl.className = 'end-overlay';
      this.endEl.innerHTML = `
        <div class="end-title" style="color:${won ? '#fde047' : '#f87171'}">${won ? '胜利' : '失败'}</div>
        <div style="color:#cbd5e1;font-size:16px">${snap.winner === 'blue' ? '蓝方' : '红方'}摧毁了敌方水晶！</div>
        <button id="btn-rematch" class="pixel-btn gold" type="button">再来一局 (${snap.rematchVotes}/${snap.playersNeeded})</button>
      `;
      this.endEl.querySelector('#btn-rematch')?.addEventListener('click', () => this.cb.onRematch());
    } else {
      this.endEl.style.display = 'none';
    }
  }

  private renderTooltip(p: SnapshotPlayer, key: 'P' | SkillKey): void {
    const sm = CHAMPION_META[p.championId].skills[key];
    this.tooltipEl.className = 'tooltip-box';
    this.tooltipEl.style.display = 'block';
    this.tooltipEl.innerHTML = `
      <div style="color:#fbbf24;font-weight:800;margin-bottom:3px">[${key}] ${sm.name}</div>
      <div style="color:#e2e8f0;margin-bottom:4px">${sm.details}</div>
      <div style="color:#7dd3fc;font-size:11px">${sm.stats}</div>
    `;
  }

  private escapeHtml(str: string): string {
    return str.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c] ?? c));
  }

  private escapeAttr(str: string): string {
    return this.escapeHtml(str);
  }
}
