# 阿卡丽 V2 候选资源

- 生成：2026-12-29，内置 Image Generation 四次，未调用外部 API。
- combat.png：黑色高马尾与面罩、绿衣、两把不同兵器（镰形 kama、苦无），四向待机/前摇/挥斩/收招。
- walk.png：参考 combat，每向接触/抬膝/另一脚接触/抬膝；不用整体平移补帧。
- skills.png：同一参考，Q 投掷、W 投烟丸、E 后翻、R 冲斩；W 手持烟丸符合投放动作。
- extra-passive.png：参考 combat，仅将双刃改成翠绿亮边；四向四个强化普攻动作。
- 构建：`uv run --with pillow python scripts/build-hero-v2-sprites.py akali`，四向 16 列共 64 帧，64px 原生图；manifest 登记强化帧与位移。
- QC：左向 E 伸腿一帧需向右注册 3px 保留完整轮廓。走路各方向四帧全部不同；技能画面不直接决定命中。
- 当前为待 Hax 验收候选，未提交/推送。实战确认 Q、被动圆环与强化/消耗、W 烟雾、E 弹道和二段、R 命中。强化移动通过现有被动 aura 指示，独立强化贴图覆盖待机与普攻动作。
