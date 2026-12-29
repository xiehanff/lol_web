# 薇恩 V2（待验收）

- 内置 Image Generation 生成原创四向角色美术，参考同一 master：`combat.png`、`walk.png`、`skills.png`、`extra-roll.png`。没有外部付费 API、视频或 Coding CLI。
- 四行顺序 down/right/up/left；combat 依次 idle/windup/attack/recover，walk 左右接触及过步，skills Q/W/E/R，extra-roll 起滚/翻滚/落地/强化射击。
- 采用 `uv run --offline --with pillow python scripts/build-hero-v2-sprites.py vayne`，64 帧，1024×256 RGBA；manifest 独立注册。
- Q 实绘三段翻滚、银雾轨迹和终点方向提示；W 真实叠层及三环爆裂；E 银色重弩、击退路径与撞墙标记；R 酒红与银色猎杀光环。命中范围与状态取原始权威数据，数值不变。
- Playwright 确认四向各四个不同的移动帧，真实 Q/R/W 事件与 E 投射物，无页面错误。E 撞墙视觉分支未在本轮训练场主动复验。
- 候选版：等待 Hax 美术验收，未提交或推送。
