# 寒冰 V2（待验收）

- 内置 Image Generation：同一 master 生成 combat/walk/skills 三张四向 4×4 RGBA 实绘角色图。walk-alternative 是追加尝试，保留原始生成图供对照，没有调用 API / 视频 / 外部 Coding CLI。
- 64px 图集 48 帧，四方向每方向独立四帧步态。因模型正反面两个接触姿态领先腿过于相似，用 `scripts/register-ashe-walk.py` 在保持弓具/肩膀原样的前提下校正后半周期的对称腿部像素（不复制帧或替代手绘动作）。
- 构建：`uv run --offline --with pillow python scripts/build-hero-v2-sprites.py ashe` 后执行 `uv run --offline --with pillow python scripts/register-ashe-walk.py`。R 全宽图的 2 格起点在防裁切注册阶段平移 1/4px；不改变游戏位置或碰撞。
- Q 权威强化射击状态/冰箭流，W 扇形几何及每支冰箭细节，E 冰鹰和真实侦察区边界/剩余时间，R 冰晶巨箭、真实撞击冰裂爆炸。P 慢速仍由原有权威状态显示，未改变任何数值。
- Playwright：四向各四帧不同，真实 Q/W/E/R 投射物及 E 侦察区域通过，无页面错误。最终用户仍需确认步态及 R 形象。
- 客户端 96、服务端 402 测试通过，未提交或推送。
