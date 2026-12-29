# Syndra V2 美术候选（待验收）
- 内置 Image Generation，蔚 V2 风格参考；combat 原稿锁定银发、紫黑双角王冠、紫黑衣甲和分叉裙摆。walk 与 skills 使用 combat 图实际引用并保持造型。四方向下、右、上、左，48 张 64px 真帧。
- 浮行以四张不同腿部、手臂、衣摆动态代替普通迈步，保持角色悬浮设定。Q/W/E/R 动作为单独实绘，光球/粒子由实际服务端事件产生。W 抓取小兵仍使用真实小兵实体画面，暗球携带/投掷同源球体绘制。
- 执行 `uv run --with pillow python scripts/build-hero-v2-sprites.py syndra`。新增只读的成功施法美术快照，不使用原本会阻止移动的 cast 动画，也不改变技能数值/范围/机制；真实走路/控制不受影响。
- 待 Hax 验收；仅独立分支。
