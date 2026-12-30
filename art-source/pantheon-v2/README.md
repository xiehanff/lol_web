# 潘森 V2 · 全套方向修订

同一全新主稿：红冠铁盔、金铜盔甲、红披风、右手长矛、左手单枚圆盾。所有正式图列均来自本轮原稿，未拼接旧图。四向依次 down/right/up/left，逻辑格 96px、高清 384px、原显示比例保持 1.13。

- combat.png：待机/蓄势/普攻/恢复。
- walk.png 和 walk-opposite.png：四向四帧足部交替，枪盾始终持握稳定。
- skills.png：Q 蓄力、W 位移、E 举盾、R 腾空。
- vertical-q-e.png：专门的纵向 Q 刺击、E 正背防御，盾牌与身体面向一致、矛尖不横插。
- shield-leap.png：四向单枪单盾 W 跃击，替代原始生成的无意双盾。

重建：`uv run --with pillow python scripts/build-pantheon-leesin-atlases.py pantheon`。保留第12列独立 Q 刺击映射；左右 Q 共享本轮普攻刺击图，前后使用专门绘制的轴向刺击。实际中心→目标权威射线与各技能数值不做修改。
