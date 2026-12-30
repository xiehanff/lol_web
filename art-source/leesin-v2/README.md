# 盲僧 V2 · 全套方向修订

全部 64 帧来自本轮同一新主稿：红眼罩、黑短辫、龙纹、赤褐练功裤、米白手足绑带，肤色、裤色和拳脚规格统一。四个方向保持武术戒备姿势；移动时手不再突然切换成出拳姿态。

- combat.png：待机/前摇/出拳/收招，纵向拳掌方向独立绘制。
- walk.png 和 walk-opposite.png：四向四帧实际交替步态，前后左右脚抬落清晰。
- skills.png：Q 推掌、W 交叉护身、E 拍地、R 踢腿。
- recasts.png：Q2 飞踢、W2 援护过渡、E2 后续、R 恢复。
- vertical-kicks.png：正向及背向独立飞踢/高踢姿态，腿部朝上/下技能轴而非横向侧踢。

重建：`uv run --with pillow python scripts/build-pantheon-leesin-atlases.py leesin`。64逻辑像素、256高清格、4行16列，atlas.png 为同源128px fallback，角色在游戏仍使用原96附近世界尺寸；未改伤害、命中、控制、冷却判定。
