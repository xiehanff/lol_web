# 蒸汽机器人 V2 候选

- 内置 image_gen 三次，combat 主图锁定金铜机甲、双管蒸汽背、青蓝眼/core，walk、skills 参考同一主图；四方向 down/right/up/left × 4 列 × 3 张 RGBA 原图。48 张高细节 64px 帧。
- combat 待机/蓄拳/打击/收拳；walk 两步接触过步交替，正背向对称镜像修正重复前脚；skills Q 飞爪伸展、W 过载运动形态、E 上勾拳、R 展臂放电。
- 复现：`uv run --with pillow python scripts/build-hero-v2-sprites.py blitzcrank`，再 `uv run --with pillow python scripts/refine-blitzcrank-v2-walk.py`。
- P 护盾青蓝节点、Q 金属机械拳与原有真实牵引链，W 持续过载蒸汽、E 放电拳/实际命中动画标志、R 范围闪电分支及粒子。瞄准以原有技能几何为准，新增服务端 E 确认击拳视觉 cue，不改变任何机制数值。
- 浏览器四方向各四帧互异，真实 Q、W、E 击飞与 cue、R 命中及所有事件通过；P 由真实服务端低血量主动受击测试验证（训练假人不会攻击，未浏览器触发）。
- 97 客户端 + 403 服务端测试通过；根位修正 combat/left/strike x 2px、walk/up/third x 1px、walk/left/third x 4px，不裁切。候选待 Hax 验收。
