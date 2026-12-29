# 斯维因（乌鸦）V2

候选已通过自测，最终美术验收由用户决定。原有 combat.png、walk.png、skills.png 是中断前生成原稿；保留 skills-original-alpha-failed.png。使用内置 ImageGen 以实际原稿为参考生成独立 demon walk 四方向各四帧，以及 demon combat 四向待机、伸爪、举爪、展翼爆发，分别存入 extra-demon-walk.png、demon-combat-original.png。后者模型返回错误低 alpha 背景，保留 RGBA 原稿并以 alpha≥190 清除半透明背景写入 extra-demon-combat.png，不改变人物笔触或构造假帧。

原稿处理使用项目 build-hero-v2-sprites.py，80 张实际绘制的 64px RGBA 帧，四向、五组：普攻动作、步态、QWER、恶魔施法、恶魔步态。技能组左向 E/R 的宽轮廓需要 3/1px 根位修正；特殊恶魔姿态部分施法与相邻动画使用相同关键帧，但四张步态不同。原有战斗判定、数值、时序不变。

Q 五束血魔电流、W 帝国之眼预警和爆发、E 往返爪与拉回、R 腐化吸血圈、P 灵魂羽毛收束均渲染现有服务器事件/几何，不增加猜测性命中或范围。普通形态与展翼形态各四方向走姿浏览器逐帧比较均为四张不同画面。

实测证据：实际 P/Q/W/E/R 事件、E 去程/返程及禁锢、W 预警/视野、R 恶魔形态/爆发、P 灵魂2层、假人 8199 HP，浏览器 0 错误。客户端 97、服务端 402 单测全部通过，双方 typecheck、500 行限制、diff check 通过。未修改服务端。
