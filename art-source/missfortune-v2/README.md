# 女枪 V2（待验收）

- 内置 Image Generation 同源角色、四向 combat/walk/skills 三张 4×4 真透明 RGBA 实绘图。红发、金边三角帽、两把燧发枪、皮衣辨识度统一。无外部付费 API / CLI。
- `uv run --offline --with pillow python scripts/build-hero-v2-sprites.py missfortune`，48 帧，768×256 RGBA，四方向四张独立步态，Q/W/E/R 专用姿态，R 连射双枪。
- Q 一次与反弹弹体用不同亮色与细尾迹；W 权威主动加速状态的暖色移动残迹；E 真实区内裁剪连续下落弹雨及命中亮闪、持续边框；R 真实扇形内限定弹幕并加强双枪炮口与预瞄轮廓。未改变技能数值或判定。
- Playwright 实际浏览器四方向各四帧，Q 首发与反弹、W active、E 持续区、R active/真实锥形波事件、三假人损血，页面错误 0。客户端96、服务端402测试通过。
- 候选待 Hax 美术验收；未提交或推送。
