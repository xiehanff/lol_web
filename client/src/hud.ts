import {fullscreenButtonMarkup} from './gameFullscreen';
import {FrameRateMeter} from './frameRateMeter';
import {healthBarLayout,HEALTH_SHIELD_COLOR,MAGIC_SHIELD_COLOR} from './healthBar';
import {remainingSkillFraction,skillDurationBorder} from './skillDurationIndicator.ts';
import {landingProgress} from './castProgress';
import {akaliPassiveHud} from './akaliPassiveHud';
import {upgradeKeyForSkill,upgradeShortcutLabel} from './skillShortcuts.ts';
import {renderKillFeed} from './killFeed';
import {annieCharge,statusChips,stackReadyLabel} from './statusIndicators';
import { updateHudDom } from './hudDom';
import {
  type ActionKey,
  type ChampionId,
  type ChampionMeta,
  type KillFeedEvent,
  type SkillKey,
  type SnapshotMessage,
  type SnapshotPlayer,
} from './protocol';
import { skillIcon } from './skillIcons';
import { isSummonerSlot,summonerHudMarkup } from './summonerUi';
import { getChampionSprite } from './sprites';

export interface HudCallbacks {
  onSkillClick: (skill: ActionKey) => void;
  onLevelUp: (skill: SkillKey) => void;
  onHoverSkillRange: (skill: ActionKey | null) => void;
  onToggleMute: () => void;
  onToggleCamLock: () => void;
  onRematch: () => void;
  onLeaveRoom:()=>void;
}

export class HudManager {
  cb: HudCallbacks;
  private mode:'lobby'|'playing'='lobby';
  private pingMs=0;
  private readonly fpsMeter=new FrameRateMeter();
  private fps:number|undefined;
  private catalog:Record<ChampionId,ChampionMeta>|null=null;
  private notice='';
  private noticeUntil=0;

  private scoreboardVisible = false;
  private helpVisible = false;
  private muted = false;
  private camLocked = true;
  private hoveredSkill: 'P' | ActionKey | null = null;
  private killFeed: (KillFeedEvent & { expireAt: number })[] = [];

  private gameEl: HTMLDivElement;
  private scoreboardEl: HTMLDivElement;
  private tooltipEl: HTMLDivElement;
  private endEl: HTMLDivElement;
  private lastHudUpdate = 0;
  private lastMatchTick=-1;
  private lastLocalPlayer:SnapshotPlayer|null=null;
  private lastGameHtml='';
  private lastScoreboardHtml='';
  private lastTooltipHtml='';
  private lastPortraitKey='';
  private lastPortraitCanvas:HTMLCanvasElement|null=null;
  private readonly onPointerOver=(e:PointerEvent)=>{
    const tip=e.target instanceof Element?e.target.closest<HTMLElement>('[data-tip]')?.dataset.tip as ('P'|ActionKey|undefined):undefined;
    if(!tip||tip===this.hoveredSkill)return;
    this.hoveredSkill=tip;
    this.cb.onHoverSkillRange(tip!=='P'?tip:null);
    if(this.lastLocalPlayer)this.renderTooltip(this.lastLocalPlayer,tip);
  };
  private readonly onPointerOut=(e:PointerEvent)=>{
    if(!this.hoveredSkill)return;
    const next=e.relatedTarget instanceof Element&&this.gameEl.contains(e.relatedTarget)?e.relatedTarget.closest<HTMLElement>('[data-tip]')?.dataset.tip as ('P'|ActionKey|undefined):undefined;
    if(next)return;
    this.clearHover();
  };
  private readonly onPointerLeave=()=>this.clearHover();
  private clearHover():void{
    if(this.hoveredSkill===null)return;
    this.hoveredSkill=null;this.lastTooltipHtml='';
    this.cb.onHoverSkillRange(null);
    this.tooltipEl.style.display='none';
  }

  constructor(root:HTMLElement,cb:HudCallbacks) {
    this.cb=cb;
    this.gameEl = document.createElement('div');
    this.scoreboardEl = document.createElement('div');
    this.tooltipEl = document.createElement('div');
    this.endEl = document.createElement('div');

    this.gameEl.style.display = 'none';
    this.scoreboardEl.style.display = 'none';
    this.tooltipEl.style.display = 'none';
    this.endEl.style.display = 'none';

    root.append(this.gameEl,this.tooltipEl,this.scoreboardEl,this.endEl);
    // Delegate clicks once so persistent controls do not accumulate listeners.
    this.gameEl.addEventListener('click', (event) => {
      const target = event.target instanceof Element
        ? event.target.closest<HTMLElement>('[data-lvl], [data-skill], [data-summoner], #btn-cam, #btn-mute, #btn-help, #btn-leave-room')
        : null;
      if (!target) return;
      if (target.dataset.lvl) {
        if (target.getAttribute('aria-disabled') !== 'true') this.cb.onLevelUp(target.dataset.lvl as SkillKey);
        return;
      }
      else if (target.dataset.skill) this.cb.onSkillClick(target.dataset.skill as SkillKey);
      else if (isSummonerSlot(target.dataset.summoner)&&target.getAttribute('aria-disabled')!=='true') this.cb.onSkillClick(target.dataset.summoner);
      else if (target.id === 'btn-cam') this.cb.onToggleCamLock();
      else if (target.id === 'btn-mute') this.cb.onToggleMute();
      else if (target.id === 'btn-help') this.helpVisible = !this.helpVisible;
      else if(target.id==='btn-leave-room')this.cb.onLeaveRoom();
    });
    this.endEl.addEventListener('click',event=>{
      const target=event.target instanceof Element?event.target.closest<HTMLElement>('button'):null;
      if(target?.id==='btn-rematch')this.cb.onRematch();
      if(target?.id==='btn-end-leave')this.cb.onLeaveRoom();
    });
    this.gameEl.addEventListener('pointerover', this.onPointerOver);
    this.gameEl.addEventListener('pointerout', this.onPointerOut);
    this.gameEl.addEventListener('pointerleave', this.onPointerLeave);
  }

  destroy():void{
    this.gameEl.removeEventListener('pointerover', this.onPointerOver);
    this.gameEl.removeEventListener('pointerout', this.onPointerOut);
    this.gameEl.removeEventListener('pointerleave', this.onPointerLeave);
    this.gameEl.remove();this.tooltipEl.remove();this.scoreboardEl.remove();this.endEl.remove();
  }

  leaveGame():void {
    this.mode='lobby';
    this.resetFps();
    this.gameEl.style.display='none';this.gameEl.replaceChildren();
    this.tooltipEl.style.display='none';this.scoreboardEl.style.display='none';this.scoreboardEl.replaceChildren();this.endEl.style.display='none';
    this.scoreboardVisible=false;this.helpVisible=false;this.hoveredSkill=null;
    this.lastLocalPlayer=null;this.lastGameHtml='';this.lastScoreboardHtml='';this.lastTooltipHtml='';
    this.lastPortraitKey='';this.lastPortraitCanvas=null;
    this.cb.onHoverSkillRange(null);
    this.killFeed=[];this.lastHudUpdate=0;this.lastMatchTick=-1;
    this.notice='';this.noticeUntil=0;
  }

  setCatalog(champions:Record<ChampionId,ChampionMeta>):void{this.catalog=champions;}
  showNotice(message:string):void{this.notice=message;this.noticeUntil=performance.now()+4000;}

  resetFps():void{
    this.fpsMeter.reset();this.fps=undefined;
    const el=this.gameEl.querySelector('#battle-fps');if(el)el.textContent='-- FPS';
  }

  observeFrame(at:number,hidden:boolean):void{
    if(this.mode!=='playing')return;
    if(hidden){this.resetFps();return;}
    const fps=this.fpsMeter.observe(at);
    if(fps===undefined||fps===this.fps)return;
    this.fps=fps;
    const el=this.gameEl.querySelector('#battle-fps');
    if(el)el.textContent=fps+' FPS';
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

  enterGame():void{
    this.mode='playing';
    this.gameEl.style.display='block';
  }

  addKillFeed(evt: KillFeedEvent): void {
    this.killFeed.unshift({ ...evt, expireAt: performance.now() + 6500 });
    if (this.killFeed.length > 5) this.killFeed.length = 5;
  }

  updateGameHud(snap: SnapshotMessage, localPlayer: SnapshotPlayer | null): void {
    if (this.mode !== 'playing') return;
    const now = performance.now();
    // Throttle DOM updates to ~15Hz for silky 60fps canvas rendering
    if (now - this.lastHudUpdate < 65) return;
    this.lastHudUpdate = now;

    if(snap.tick<this.lastMatchTick)this.killFeed=[];
    this.lastMatchTick=snap.tick;
    this.killFeed = this.killFeed.filter((k) => k.expireAt > now);

    const mins = Math.floor(snap.time / 60);
    const secs = Math.floor(snap.time % 60);
    const timeStr = `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;

    let bottomHtml = '';
    if (localPlayer) {
      const meta = this.catalog?.[localPlayer.championId];
      if(!meta)return;
      const health=healthBarLayout(localPlayer.hp,localPlayer.maxHp,localPlayer.shield,localPlayer.magicShield);
      const hpPct=health.healthEnd*100;
      const ordinaryEnd=health.ordinaryEnd*100;
      const magicEnd=health.magicEnd*100;
      const mpPct = Math.max(0, Math.min(100, (localPlayer.mp / Math.max(1, localPlayer.maxMp)) * 100));
      const xpPct =
        localPlayer.xpToNext > 0
          ? Math.max(0, Math.min(100, (localPlayer.xp / localPlayer.xpToNext) * 100))
          : 100;

      const stackLabel=stackReadyLabel(localPlayer),charge=stackLabel?annieCharge(localPlayer):undefined;
      const skills: SkillKey[] = ['Q', 'W', 'E', 'R'];

      bottomHtml = `
        <div class="bottom-hud">
          <div class="combat-hud-overlays">${landingProgress(localPlayer)}${akaliPassiveHud(localPlayer)}${statusChips(localPlayer.statuses)}</div>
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
            <span title="暴击率">暴 <strong>${(100*(localPlayer.stats.critChancePct??0)).toFixed(1)}%</strong></span>
            <span title="技能伤害增幅">增 <strong>${(100*(localPlayer.stats.skillAmpPct??0)).toFixed(1)}%</strong></span>
            <span title="技能冷却缩减">冷 <strong>${(100*(localPlayer.stats.cooldownReductionPct??0)).toFixed(1)}%</strong></span>
          </div>

          <div class="hud-center">
            <div class="hud-identity">
              <div>
                <span class="swatch-dot" style="background:${localPlayer.themeColor.hex};vertical-align:middle;margin-right:4px"></span>
                <strong style="color:${localPlayer.themeColor.light}">${this.escapeHtml(localPlayer.username)}</strong>
                <span style="color:#cbd5e1"> · ${localPlayer.championName}</span>
              </div>
              <div style="color:#fde047;font-weight:700">
                ${localPlayer.kills} / ${localPlayer.deaths} / ${localPlayer.assists} &nbsp; CS ${localPlayer.cs} (${localPlayer.cannonCs??0}炮) · 塔 ${localPlayer.turretKills??0}/${localPlayer.turretAssists??0}
              </div>
            </div>

            <div class="skill-row">
              <div class="skill-point-label">点数 <strong>${localPlayer.skillPoints}</strong></div>
              <div class="skill-slot passive ${localPlayer.skills.passiveActive?'active-glow':''}" data-tip="P">
                <div class="skill-key">P</div>
                ${skillIcon(localPlayer.championId, 'P')}
                <div class="skill-name-mini">${this.escapeHtml(String(meta.skills.P.name.slice(0, 2)))}</div>
                ${localPlayer.skills.passiveStacks!==undefined?`<div class="skill-charges">${localPlayer.skills.passiveStacks}${localPlayer.skills.passiveMaxStacks?`/${localPlayer.skills.passiveMaxStacks}`:''}</div>`:''}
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
                  const noMana = !locked && !st.waitingConsume && localPlayer.mp < st.manaCost;
                  const duration=remainingSkillFraction(st,localPlayer.alive);
                  const glow = st.active ? 'active-glow' : '';
                  const charging=sk==='Q'&&localPlayer.championId==='pantheon'&&st.active&&st.chargeRatio!==undefined;
                  return `
                    <div class="skill-slot ${locked ? 'locked' : ''} ${noMana ? 'nomana' : ''} ${glow} ${duration!==undefined?'timed-active':''}" data-skill="${sk}" data-tip="${sk}">
                      <button class="lvl-up-btn" data-lvl="${sk}" aria-label="升级 ${sk}" title="升级 ${sk}（${upgradeKeyForSkill(sk)} / Ctrl+${upgradeKeyForSkill(sk)}）" aria-disabled="${!st.canLevelUp}" type="button" ${st.canLevelUp ? '' : 'disabled'}>＋</button>
                      <div class="skill-key">${sk}</div>
                      ${skillIcon(localPlayer.championId, sk)}
                      <div class="skill-name-mini">${this.escapeHtml(String(sm.name.slice(0, 2)))}</div>
                      ${st.maxCharges ? `<div class="skill-charges">${st.charges ?? 0}/${st.maxCharges}</div>` : ''}
                      ${charging?`<div class="skill-empower-tag">${Math.round((st.chargeRatio??0)*100)}%</div>`:onCd ? `<div class="skill-cd-overlay">${duration!==undefined?'CD ':''}${st.cd > 1 ? Math.ceil(st.cd) : st.cd.toFixed(1)}</div>` : ''}
                      ${skillDurationBorder(duration)}
                      <div class="skill-pips">
                        ${Array.from({ length: sk === 'R' ? 3 : 5 })
                          .map((_, i) => `<span class="skill-pip ${i < st.rank ? 'filled' : ''}"></span>`)
                          .join('')}
                      </div>
                    </div>
                  `;
                })
                .join('')}
              ${summonerHudMarkup(localPlayer.summonerSpells,localPlayer.alive)}
            </div>

            <div class="bars-wrap">
              <div class="bar-track" title="普通护盾 ${health.ordinary} · 魔法盾 ${health.magic}">
                <div class="bar-fill hp" style="width:${hpPct}%"></div>
                <div class="bar-fill shield" style="left:${hpPct}%;width:${ordinaryEnd-hpPct}%;background:${HEALTH_SHIELD_COLOR}"></div>
                <div class="bar-fill magic-shield" style="left:${ordinaryEnd}%;width:${magicEnd-ordinaryEnd}%;background:${MAGIC_SHIELD_COLOR}"></div>
                <div class="bar-label">${localPlayer.hp}${localPlayer.shield > 0 ? ` (+${localPlayer.shield})` : ''} / ${localPlayer.maxHp}</div>
              </div>
              ${localPlayer.maxMp>0?`<div class="bar-track mp ${localPlayer.resourceType==='rage'?'rage':localPlayer.resourceType==='energy'?'energy':''}" title="${localPlayer.resourceType==='rage'?'怒气':localPlayer.resourceType==='energy'?'能量':'法力'}">
                <div class="bar-fill mp" style="width:${mpPct}%"></div>
                <div class="bar-label">${localPlayer.mp} / ${localPlayer.maxMp}</div>
              </div>` : '<div class="resource-free">无消耗</div>'}
              ${charge?`<div class="annie-stun-meter ${charge.ready?'ready':''}" title="被动层数"><div class="annie-stun-cells">${Array.from({length:charge.max},(_,i)=>`<span class="annie-stun-cell ${i<charge.current?'filled':''}"></span>`).join('')}</div><strong>${charge.ready?stackLabel:charge.current+'/'+charge.max}</strong></div>`:''}
              <div class="bar-track xp" title="经验 ${localPlayer.xpToNext>0?localPlayer.xp+'/'+localPlayer.xpToNext:'满级'}">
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
          <div><strong>左键 / 右键</strong>：移动 / 锁定攻击（触控板单指 / 双指点击）</div>
          <div><strong>A + 左键</strong>：攻击移动</div>
          <div><strong>S</strong>：停止当前动作</div>
          <div><strong>Q / W / E / R</strong>：快速施放技能</div>
          <div><strong>D / F</strong>：召唤师技能（按键快速施放）</div>
          <div><strong>Shift + Q/W/E/R/D/F</strong>：预瞄，左键确认，右键取消</div>
          <div><strong>点击技能图标</strong>：需要目标的技能先预瞄，自身技能直接施放</div>
          <div><strong>蔚 Q</strong>：按下蓄力 / 松开突进 / 轻按短冲</div>
          <div><strong>潘森 Q</strong>：轻按突刺 / 按住蓄力松手投矛</div>
          <div><strong>${upgradeShortcutLabel()}</strong>：升级技能</div>
          <div><strong>Space</strong>：居中视角 · <strong>Y</strong>：锁定/解锁</div>
          <div><strong>Tab</strong>：查看记分板</div>
        </div>`
      : '';

    this.lastLocalPlayer = localPlayer;
    const gameHtml = `
      <div class="top-bar">
        <span class="score-blue">${snap.blueKills}</span>
        <span class="match-time">${timeStr}</span>
        <span class="score-red">${snap.redKills}</span>
        <span style="color:#94a3b8;font-size:11px">${this.pingMs} ms</span>
      </div>
      <div class="top-right-tools">
        <span id="battle-fps" class="battle-fps">${this.fps===undefined?'-- FPS':this.fps+' FPS'}</span>
        <button id="btn-cam" class="mini-btn" type="button">${this.camLocked ? '视角:锁定(Y)' : '视角:自由(Y)'}</button>
        <button id="btn-mute" class="mini-btn" type="button">${this.muted ? '静音' : '音效'}</button>
        ${fullscreenButtonMarkup('mini-btn')}
        <button id="btn-help" class="mini-btn" type="button">操作?</button>
        <button id="btn-leave-room" class="mini-btn room-leave-btn" type="button">退出房间</button>
      </div>
      ${this.noticeUntil>now?`<div class="battle-room-notice" role="alert">${this.escapeHtml(this.notice)}</div>`:''}
      ${helpHtml}
      ${renderKillFeed(this.killFeed,now)}
      ${deathHtml}
      ${bottomHtml}
    `;
    if (gameHtml !== this.lastGameHtml) {
      this.lastGameHtml = gameHtml;
      updateHudDom(this.gameEl, gameHtml);
    }

    // Draw portrait sprite only when champion, team color, or canvas node changed
    if (localPlayer) {
      const pc = this.gameEl.querySelector<HTMLCanvasElement>('#hud-portrait');
      const portraitKey = `${localPlayer.championId}:${localPlayer.themeColor.hex}`;
      if (pc && (pc !== this.lastPortraitCanvas || portraitKey !== this.lastPortraitKey)) {
        this.lastPortraitCanvas = pc;
        this.lastPortraitKey = portraitKey;
        const pctx = pc.getContext('2d')!;
        pctx.imageSmoothingEnabled = false;
        pctx.clearRect(0, 0, pc.width, pc.height);
        const sp = getChampionSprite(localPlayer.championId, localPlayer.themeColor, 'idle', false, 2);
        pctx.drawImage(sp, (pc.width - sp.width) / 2, (pc.height - sp.height) / 2 + 2);
      }
    }

    if (this.hoveredSkill && localPlayer) this.renderTooltip(localPlayer, this.hoveredSkill);
    else if (this.tooltipEl.style.display !== 'none') this.tooltipEl.style.display = 'none';

    // Scoreboard
    if (this.scoreboardVisible) {
      const playersSorted = (snap.scoreboard?[...snap.scoreboard]:snap.players.filter(p=>!p.trainingDummy)).sort((a, b) => {
        if (a.team !== b.team) return a.team === 'blue' ? -1 : 1;
        return b.kills - a.kills;
      });
      this.scoreboardEl.className = 'scoreboard-overlay';
      const sbHtml = `
        <div class="scoreboard-card">
          <div style="display:flex;justify-content:space-between;align-items:center">
            <strong>嚎哭深渊 · 战绩统计</strong>
            <span style="font-size:12px;color:#94a3b8">蓝 ${snap.blueKills} : ${snap.redKills} 红</span>
          </div>
          <table class="sb-table">
            <thead>
              <tr><th>队伍</th><th>玩家 ID</th><th>英雄</th><th>等级</th><th>K / D / A</th><th>补兵</th><th>拆塔/参与</th><th>成长</th><th>英雄伤害</th></tr>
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
                  <td title="炮车 ${p.cannonCs??0}">${p.cs}</td>
                  <td>${p.turretKills??0}/${p.turretAssists??0}</td>
                  <td>${(p.growthPoints??0).toFixed(1)}</td>
                  <td>${p.damageDealt}</td>
                </tr>
              `
                )
                .join('')}
            </tbody>
          </table>
        </div>
      `;
      if (sbHtml !== this.lastScoreboardHtml) {
        this.lastScoreboardHtml = sbHtml;
        this.scoreboardEl.innerHTML = sbHtml;
      }
    }

    // Match End banner
    if (snap.matchState === 'ended' && snap.winner) {
      const won = localPlayer ? localPlayer.team === snap.winner : false;
      this.endEl.style.display = 'flex';
      this.endEl.className = 'end-overlay';
      updateHudDom(this.endEl,`
        <div class="end-title" style="color:${won ? '#fde047' : '#f87171'}">${won ? '胜利' : '失败'}</div>
        <div style="color:#cbd5e1;font-size:16px">${snap.winner === 'blue' ? '蓝方' : '红方'}摧毁了敌方水晶！</div>
        <button id="btn-rematch" class="pixel-btn gold" type="button">再来一局 (${snap.rematchVotes}/${snap.playersNeeded})</button>
        <button id="btn-end-leave" class="pixel-btn secondary" type="button">退出房间，返回大厅</button>
      `);
    } else {
      this.endEl.style.display = 'none';
    }
  }

  private renderTooltip(p: SnapshotPlayer, key: 'P' | ActionKey): void {
    let html='';
    if(isSummonerSlot(key)){
      const st=p.summonerSpells?.[key];if(!st){this.tooltipEl.style.display='none';this.lastTooltipHtml='';return;}
      html='<div style="color:#fbbf24;font-weight:800;margin-bottom:3px">['+key+'] '+this.escapeHtml(st.name)+'</div><div>'+this.escapeHtml(st.description)+'</div><div style="color:#7dd3fc;font-size:11px">冷却 '+st.maxCd.toFixed(1)+' 秒'+(st.markedCast?' · 再次按键冲向标记目标':'')+'</div>';
    }else{
      const sm = this.catalog?.[p.championId]?.skills[key];
      if(!sm)return;
      html=`
      <div style="color:#fbbf24;font-weight:800;margin-bottom:3px">[${key}] ${this.escapeHtml(String(sm.name))}</div>
      <div style="color:#e2e8f0;margin-bottom:4px">${this.escapeHtml(String(sm.details))}</div>
      <div style="color:#7dd3fc;font-size:11px">${this.escapeHtml(String(sm.stats))}</div>
    `;
    }
    this.tooltipEl.className='tooltip-box';
    this.tooltipEl.style.display='block';
    if(html!==this.lastTooltipHtml){this.lastTooltipHtml=html;this.tooltipEl.innerHTML=html;}
  }

  escapeHtml(str: string): string {
    return str.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c] ?? c));
  }

  escapeAttr(str: string): string {
    return this.escapeHtml(str);
  }
}
