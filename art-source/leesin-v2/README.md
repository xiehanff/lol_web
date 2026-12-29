# 盲僧 V2 候选

- 2026-12-29 内置 Image Generation 四次，不调用额外付费外部 API。
- combat.png：红眼罩、马尾辫、龙纹、红色练功裤与拳脚绷带，四向待机/前摇/拳掌/收招。
- walk.png：参考 combat，四向各四帧迈步/过步；RGBA 背景微弱透明色噪经原构建器 alpha ≥128 阈值排除，最终图集无背景。
- skills.png：天音波推掌、金钟罩交叉防御、天雷破拍地、猛龙摆尾飞踢。
- extra-recasts.png：Q2 飞踢、W 援护前跃、E2 收掌、R 收腿定格。真实服务端动作标志区分实际 Q2/W/E2，数值与命中判定不变。
- 构建：`uv run --with pillow python scripts/build-hero-v2-sprites.py leesin`，四向 16 列共 64 帧，64px 原生，manifest 绑定。
- 浏览器实际训练确认 Q 弹道/目标标记/Q2、W 自身护盾、E/E2、R、被动激活，四向 4 个移动帧均独立；W 友方援护的动作仅有单人实验室预览，未真实多人验收。待 Hax 验收，不提交、不推送。
