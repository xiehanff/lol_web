# Lux V2 美术候选（待验收）
- 参考：已验收 Vi V2 画风；用内置 Image Generation 生成 combat.png（待机、前摇、普攻、收招），walk.png（四个角色方向的触地/过步），skills.png（Q/W/E/R 身体动作，无光效）。后两张直接引用 combat 图，保持金发、蓝白金甲、法杖、披风。
- 方向顺序：下、右、上、左。统一 64px 原生格，48 张关键帧，完整 RGBA 原稿保留。运行 `uv run --with pillow python scripts/build-hero-v2-sprites.py lux`。
- Q 光之束缚以交叉光环表现；W 双程回旋棱镜为蓝白；E 飞行光球、落地星阵与剩余时长环；R 蓄力线/实际爆发分离，采用真实长度宽度；P 标记和引爆星芒。Phaser 粒子只消费权威消息，原始数值/机制不变。
- 素材方向与姿态经逐格检查；仍需 Hax 验收。仅独立工作树。
