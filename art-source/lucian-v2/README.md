# 卢锡安 V2（待验收）

- 内置 Image Generation 生成同一角色参考四方向 combat/walk/skills 三张 4×4 RGBA 实绘图。双圣枪、白金外套、深肤与白发纹理保持辨识度。combat-original.png 保留原图；生成图背景存在半透明灰雾，`scripts/register-lucian-alpha.py` 将 alpha>=218 保留、不修改 RGB。
- 先 `uv run --offline --with pillow python scripts/register-lucian-alpha.py`，再 `uv run --offline --with pillow python scripts/build-hero-v2-sprites.py lucian`，输出 48 帧 768×256 RGBA。四向各四实绘步态，Q/W/E/R 独立姿态，E 位移映射正确，强化普攻双枪使用独立的双枪瞄准姿态。
- 双枪被动就绪、R 连射炮口火光依权威状态变化；Q 透体圣光线、W 十字星与标记后加速粒子、E 权威位移指示器、R 全半径弹体与尾迹；未改数值。
- Playwright 四方向各四帧，P 双枪后续子弹、Q/W/R 技能、E 位移、被动状态均确认，页面错误 0。服务端402，客户端96测试通过。
- 待 Hax 美术验收，未提交/推送。
