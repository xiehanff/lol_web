import {upgradeShortcutLabel} from './skillShortcuts.ts';

/** Lobby-only, player-facing guide. Reuses the live shortcut label. */
export function quickStartGuideMarkup(open:boolean):string{
  return `<section class="quick-guide" aria-label="快速上手">
    <div class="quick-guide-heading">
      <div><strong>玩过 LOL？一分钟上手</strong><small>操作大体相似，但成长和联机规则不同。</small></div>
      <button class="pixel-btn secondary" type="button" data-action="guide" aria-expanded="${open}"${open?' aria-controls="quick-guide-content"':''}>${open?'收起指南':'新手指南'}</button>
    </div>
    ${open?`<div id="quick-guide-content" class="quick-guide-grid">
      <article class="guide-card"><h3><span>01</span> 操作与技能</h3>
        <dl class="guide-controls">
          <dt>左键 / 右键</dt><dd>点地面移动，点敌人普攻；触控板单指 / 双指点击也可以。</dd>
          <dt>A → 左键</dt><dd>攻击移动；S 停止当前动作。</dd>
          <dt>Q W E R / D F</dt><dd>快速施放英雄 / 召唤师技能（雪球命中后可再按突进）；Shift + 技能键预瞄，左键确认、右键或 Esc 取消。</dd>
          <dt>${upgradeShortcutLabel()}</dt><dd>升级技能，也可点击技能栏上的 ＋。若浏览器或系统截获 Ctrl 组合，直接按数字键即可。长按型技能如蔚 Q、潘森 Q 松键释放。</dd>
          <dt>Space / Y / Tab</dt><dd>镜头居中 / 切换镜头锁定 / 查看战绩。</dd>
        </dl>
        <p>3 级开局，Q/W/E 已学，R 随等级解锁。悬停技能查看说明与范围；金色渐退边框代表剩余持续时间，CD 数字代表冷却。</p>
      </article>
      <article class="guide-card"><h3><span>02</span> 无装备成长</h3>
        <p>没有商店、金币和装备，等级与战斗贡献直接变成永久属性。射手侧重攻速暴击，法师侧重增幅急速，坦克侧重生命双抗，战士侧重攻击急速，刺客按英雄机制侧重爆发与收割。</p>
        <ul><li>击杀 &gt; 最后一击拆塔 &gt; 助攻 &gt; 参与拆塔。</li><li>补兵也有微量永久属性，炮车是普通兵的三倍；死亡不清空成长。</li><li>使用蓝量的英雄击杀或助攻恢复 15% 最大蓝量。</li></ul>
      </article>
      <article class="guide-card"><h3><span>03</span> 大乱斗战场</h3>
        <p>单桥红蓝对抗，外塔 → 二塔 → 双门牙塔 → 水晶依次解锁。草丛会阻挡敌方视野，丢失目标后追击停止。</p>
        <ul><li>跟兵线推进，注意敌塔圆形警示和锁定提示。</li><li>治疗符文拾取后短暂延迟，在范围内回血。</li><li>技能命中可接续普攻；移动、停止等手动命令优先。</li></ul>
      </article>
      <article class="guide-card"><h3><span>04</span> 开局与练习</h3>
        <p>想熟悉英雄先进入单人训练：自由升级、无冷却、无限资源、放置假人，无需准备。</p>
        <p>多人游戏选择阵营与英雄，全部准备后由房主开始加载，所有玩家资源加载完成才同步开局；加载或对战中的房间不允许新玩家加入。断线后使用同一游客身份恢复本局英雄和成长，房主离开且有人参战时转移房主。</p>
      </article>
    </div>`:''}
  </section>`;
}
