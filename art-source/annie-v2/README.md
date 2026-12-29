# Annie V2 美术候选（待验收）
- 内置 Image Generation，风格参照蔚 V2；combat 原稿锁定红色双马尾、紫色哥特裙、棕靴、左手小熊。walk、skills、Tibbers 以 combat 图作为实际图像引用。
- 4×4 四行统一下/右/上/左；combat 待机/前摇/普攻/收招，walk 交替迈步与过步，skills Q/W/E/R，extra-tibbers 真实巨熊待机/双侧步态/挥爪。共 64 张真实生成帧，64px/格；提伯斯运行时随原有碰撞体等比例绘制。
- 素材构建: `uv run --with pillow python scripts/build-hero-v2-sprites.py annie`。不改变攻击、技能数值、冷却和召唤机制；新增可选的真实召唤光环半径快照，仅供画面展示。Q 火球、W 火浪、E 熔岩盾、R 火焰召唤、P 就绪提示皆与服务器状态一致。
- 待 Hax 验收；仅独立分支。
