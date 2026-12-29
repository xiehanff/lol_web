# Veigar V2 美术候选（待验收）
- 内置 Image Generation；参考已验收蔚 V2 风格，combat 锁定紫金大帽、暗面黄眼、晶石法杖、短腿巨手。walk 和 skills 实际引用 combat 图；四方向下/右/上/左，各四张真实姿态，48 张 64px 帧。
- Q/W/E/R 身体动作独立于光效。Q 暗紫晶体飞弹，W 权威延迟陨石降落/撞击，E 保留已有立体魔法围栏、清晰的安全中心和真实环预警并添加周围符文火星，R 保留曾特别设计的大球、精确碰撞核心和透明光晕，新增独立原生粒子尾迹。成功施法只读快照用于瞬发动作，不影响移动或技能公式。
- 执行 `uv run --with pillow python scripts/build-hero-v2-sprites.py veigar`。
- 待 Hax 验收；仅独立分支。
