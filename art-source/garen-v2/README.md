# 盖伦 V2 候选

使用内置 Image Generation，以蔚已验收素材作画风参考，combat.png 为同源角色主稿，walk.png、skills.png 按主稿生成。四方向各四张实绘步态及技能关键姿态，总计 48 帧，原生 96px 格。巨剑和披风完整保留，三组统一中位高度 62px（保持重甲英雄体量）。左向普攻命中帧因长剑贴边做了 5px 水平根点校正，不裁剪武器，需美术验收时观察。构建：
`uv run --with pillow python scripts/build-hero-v2-sprites.py garen 96 62`。
E 使用四个方向真实旋转关键图，不是重复同一姿态；P 回血提示读取被动及实际 HP，Q 强化及冲击，W 减伤提示与实际魔法盾分离，E 旋转刀光、R 目标锁定和大剑真实处决粒子。数值机制未改。验收前仅本地候选。
