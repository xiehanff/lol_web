# 蛮王 V2 候选

内置 Image Generation，蔚 V2 作画风参考获得 combat.png 主稿，随后 walk.png、skills.png 均使用角色主稿。三张 4×4 RGBA 图，多方向顺序 down/right/up/left；四帧迈步/过步、普攻流程、Q 血性杀戮/W 蔑视/E 旋风斩/R 不死之怒分别实绘。96px 单元保留巨剑，统一中位 60px 人物/装备高度，输出 48 帧；E 左右冲刺图边界做 3/5px 根点校正，不裁剪武器，需艺术验收留意。
构建：`uv run --with pillow python scripts/build-hero-v2-sprites.py tryndamere 96 60`。
R 真正激活才使用染红角色与怒态待机/前摇；移动保留四步循环。怒气条、环形提示读取权威怒气，Q 回血、W 削弱和 E 冲刺、R 免死实际事件驱动刀光和粒子。E 预瞄遵守实际鼠标距离与地形截断。技能机制/数值不改，用户验收前留本地候选。
