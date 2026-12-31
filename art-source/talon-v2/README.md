# 泰隆 V2 角色素材

经典灰蓝兜帽、银灰右腕刃、短分叉深蓝披风的低重心近战刺客。原稿均为本次内置 ImageGen 生成的原始透明 PNG，不引用外部版权原图或旧英雄素材。后两组以第一组为同一角色设计参考，固定服装、比例、腕刃归属及 35° 俯视角。

- `combat.png`：待机、普攻前摇/命中/收招。
- `walk.png`：四步循环，左右脚轮换、保持俯身低重心、固定脚底，不允许抬腿跳跃。
- `skills.png`：Q 强化刺击、W 双手一起向前释放、E 低身快速错身、R 双臂前置释放。上下方向 W/R 双手位于身体前方中轴。角色素材不包含技能飞刀、光效、烟雾或判定几何。
- `w-raised-hands.png`：以原始角色为参考单独再生成四向 W 动作，实际仅注册右、左两帧（原前/后手已对齐）；保持身躯根点，手臂抬至眼部高度。实际 256px 高清格的左右手中心约 (218,110)、(38,110)，与公共弹道视觉平面的垂直差约 0.2 world，权威射线不变。

前三张原稿均为 4×4 网格，行顺序下、右、上、左；W 修订为 1×4 同方向顺序。角色中心由 `registration.json` 明确指定各帧 rootX（躯干中心而非带武器外接矩形中心），统一每源像素 0.19 逻辑像素、64px 逻辑格、共同 59px 脚底。共用导出器移除原稿远离角色的小型孤立像素，保留原始真实 alpha；分别从源图重采样 2×/4×，不放大旧图。

复现：

```sh
uv run --with pillow python scripts/build-hero-v2-sprites.py talon
uv run --with pillow python scripts/build-hero-v2-sprites.py talon --detail
uv run --with pillow python -m unittest discover -s scripts/test -p test_talon_atlas.py
```

导出为 `client/public/art/talon-v2/atlas.png`（1536×512）和 `detail.webp`（3072×1024），共 48 帧、四向 12 列。图集验收包含像素透明边界、不裁切、近白污染边缘筛查、脚底稳定及各向四步差异。实际训练场验收另记录，不以静态图集证明技能命中或实际动作。

## W / R 共用圆形双刃武器

`blades-round.png` 是已生成圆形双弧刃的同源去程冷银和回程青蓝高光两帧，W/R 使用完全相同的造型、直径、颜色与全局视觉自旋（2.5 转/秒）。R 驻留期间只固定碰撞位置，武器仍旋转；W 同一权威 tick 立即回收。两种技能的物理机制和数量不互相混用。

`uv run --with pillow python scripts/build-talon-blades.py` 只从这张原稿导出 512×256 的两格 PNG；W/R 四个语义名共享同一对像素坐标，旧匕首原稿与旧 R 弯刃不再维护。实际浏览器验收另记录在对应专项日志。
