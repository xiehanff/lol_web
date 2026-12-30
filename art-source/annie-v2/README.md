# 安妮 V2 同源重绘

`model-lock.png` 唯一锁定稿：红双马尾、粉发结、绿眼、深紫长袖外套/裙摆粉纹、同一金纽扣与棕色靴，左手固定抱棕色玩具熊；提伯斯由同一布熊设计派生（圆耳、缝线、X补丁、肚皮钮扣、橙色眼睛）。普通动作不再拼接旧套素材。

- `model-combat.png`：右掌前摇/实际释放/收招；`model-walk.png`：同一姿态低膝四步行走。
- `model-skills.png`：Q/W/E/R 独立手势；`model-vertical-spells.png` 重新绘制上下普通攻击及Q/W，前向手掌跨胸到身体中轴附近、后向上举到两马尾之间，避免用肩边侧掌作为上方向发射点。
- `model-tibbers.png`：同一巨熊的四向待机、双接触步与挥爪。真实碰撞体、攻击、召唤持续时间不变。
- `scripts/annie_full_atlas.py` 独立注册六张源图到16列四向64格；统一脚底高度、面部中心与同组色板，保留真实源图而非后期手绘替换。运行时由原始权威状态决定 P 就绪、Q/W/E/R 与召唤效果，图像不能改动实际命中轴。
- 构建后普通 PNG 2048×512，高清 lossless WebP 4096×1024；manifest 仅更新 revision 至 `2-locked-model`，既有索引保持。
- 像素回归 `scripts/test/test_annie_locked_atlas.py` 验证真实普通/高清 64 帧、同色板、四步不同脚部、熊步态/爪及上下中央实际手掌。真实训练验收另记录。
