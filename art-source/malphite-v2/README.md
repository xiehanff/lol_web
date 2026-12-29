# 石头人 V2 候选

- 生成：内置 image_gen 三次；战斗主图锁定人物形象（熔岩岩甲、琥珀裂纹）、walk 与 skills 以其为参考。统一 down/right/up/left，三张 4×4 真透明图。
- combat：待机、前摇、普攻、收招；walk：接触/过步、相反接触/过步；skills：投石、强化拳、双拳砸地、前倾冲锋。48 个 64px 帧。
- 复现：`uv run --with pillow python scripts/build-hero-v2-sprites.py malphite`，然后 `uv run --with pillow python scripts/refine-malphite-v2-walk.py`（对原本重复前脚的对称正背向关键帧镜像/重排，保留动作细节）。图集运行时量化，不改变游戏碰撞尺寸。
- 技能绘制用实际服务端范围、命中事件、粒子预算。P 花岗岩碎石护盾、Q 旋转熔岩巨石，W 锥形石片/强化普攻、E/R 岩裂震波和喷发碎屑，R 落地提示对齐真实落点。无数值和服务端修改。
- QA：客户端 98，服务端 402 项通过；浏览器 4×4 帧互异；真实训练场 P/Q/W/E/R 对应状态及事件均验证，JS 错误 0。combat/left/strike 根位移修正 1 像素，不裁切。W 及 R 表现跟随实际状态。候选，待用户验收，未提交。
