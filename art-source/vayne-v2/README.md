# 薇恩 V2 同源角色重绘

`model-lock.png` 是唯一设计锁定稿：普通/重弩各四向，统一红色圆眼镜、深紫高马尾及金属发环、银肩膝甲、深色皮甲、两尾暗酒红披风、黑靴和五官。R 只改变双手重弩与低重心，不更换服装或肤色。暗雾是运行时独立状态效果，不烘焙到角色图上。

六个动作源图均从此锁定稿派生，而非复用旧的多套生成素材：

| 源图 | 4列顺序（每行依次下、右、上、左） |
|---|---|
| `model-normal-combat.png` / `model-ultimate-combat.png` | 提弩前摇、发射、收招、强力 E / 强化普攻 |
| `model-normal-walk.png` / `model-ultimate-walk.png` | 四步接触/过步，低幅自然步态、脚不抬至膝部 |
| `model-normal-roll.png` / `model-ultimate-roll.png` | Q 起滚、收身翻滚、落地、R 发动 |

使用 `scripts/vayne_full_atlas.py` 将源图注册到实际 32×4 共128格。普通待机50余逻辑像素，R 降低至46逻辑像素。所有同方向动作共享脚底平面与面部/后背重心；走路同组使用相同缩放。使用整组色调曲线对齐锁定稿的皮甲、披风、肤色，避免按帧调色造成闪动。上下攻击武器位于身体中线；侧向枪口明确可见。普通 W/重弩 W 是被动，沿用准备姿态；Q 施法与位移使用实际翻滚系列；E/强化普攻使用各自重心更低的强射姿态。旧素材不参与运行时图集构建。

构建：`uv run --offline --with pillow python scripts/build-hero-v2-sprites.py vayne`。产物普通 `atlas.png` 4096×512，高清 lossless `detail.webp` 8192×1024。

实际产物像素回归：`uv run --offline --with pillow python scripts/test/test_vayne_full_atlas.py`（普通/高清128格内容、同色板、四步实际差异、脚底、重弩低姿态、上下中心武器）。真实训练场武器和移动的连续帧仍需通过项目 QA 路径复核，不能只凭静态源图算作验收。
