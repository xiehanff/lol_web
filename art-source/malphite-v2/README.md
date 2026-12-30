# 墨菲特 V2 同源图集（coherent-3-axis）

- 48 帧，逻辑格 80px、2x 与 4x 同源注册。新母版 combat/walk/skills + 同源 axial-refinements 与 axial-rear-hands，只修改需要修正的前后 Q/W 与背向四步态；不拼旧运行素材。
- 构建：`uv run --with pillow python scripts/build-hero-v2-sprites.py malphite`；4x 用 `--detail`。注册信息来自 registration.json，旧步态修正脚本不再调用。
- 实景验证：WebGL/Canvas 40 项四向 AA/Q/W/E/R，额外 Q/R 16 项；P 破盾并 8 秒恢复，四向步态实际捕获。Q 650/s 直线权威轴误差0，R 命中及落点误差≤0.00076 world。背向 Q 掌可能被头顶名牌局部覆盖，不改变判定。
- 仅美术和 Q 视觉锚点调整，不改变伤害、碰撞或技能范围。后续用户视觉验收与全局实测仍按项目门禁执行。
