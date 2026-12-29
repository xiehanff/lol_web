# 扭曲树精 V2 候选

- 生成：内置 image_gen combat 主图锁定木质躯干、枝杈大手、翠叶和青眼；walk、skills 同主图参考。RGBA 4×4 × 3，48 真实关键帧，保留原图与公共构建脚本。移动四方向四张实际不同帧；正背向接触帧的领先脚相近，建议用户慢放确认步态，不冒充完美动作。
- 技能：Q 树根地裂和近身冲击，W 枝干冲刺、真实不可选中与束缚，E 树苗飞行与草丛强化陷阱，R 编织根须、叶片原生粒子，全桥分支范围沿用已有 `vineBranches`，P 就绪地表叶环。没有新增服务端逻辑或改动技能数值。
- 复现：`uv run --with pillow python scripts/build-hero-v2-sprites.py maokai`。
- QA：97 client + 402 server=499；浏览器四方向各四张不同帧，P 就绪、Q 线/近圈、W 命中/不可选中、E 爆发、R 多根实际弹道和禁锢伤害可见。JS 错误 0。根位调整 combat/down/strike y 1px，skills/left/throw x 5px，无裁切。原稿生成 walk 初次被输出安全过滤（未保存），正常树精行走重试成功。
- 候选待 Hax 验收；未提交/推送。
