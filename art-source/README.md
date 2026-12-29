# 英雄 V2 美术资源

25 位英雄均完成独立候选与自测，Hax 已批准合入 main。旧 V1 形象代码不再保留在运行时。

集成验证：125 客户端 + 405 服务端测试全部通过；双端 TypeScript、生产前端构建、500 行守卫通过；浏览器逐位渲染四方向各四张不同步态，25/25 均初始化真实训练房（满级、三个假人、无冷却），未出现页面脚本异常。

每英雄的原稿、生成/注册说明、具体单独自测及警示见 `art-source/<id>-v2/`。单人训练无法覆盖的多人技能场景、个别视觉警示按 Hax 要求暂留；自测不等同于逐项用户验收。

| 英雄 | 原生关键帧 | 逻辑单元格 |
|---|---:|---:|
| ahri | 48 | 64px |
| akali | 64 | 64px |
| annie | 64 | 64px |
| ashe | 48 | 64px |
| blitzcrank | 48 | 64px |
| braum | 64 | 64px |
| garen | 48 | 96px |
| jinx | 64 | 64px |
| leesin | 64 | 64px |
| leona | 48 | 64px |
| lucian | 48 | 64px |
| lux | 48 | 64px |
| malphite | 48 | 64px |
| maokai | 48 | 64px |
| masteryi | 80 | 64px |
| missfortune | 48 | 64px |
| morgana | 64 | 64px |
| pantheon | 48 | 96px |
| swain | 80 | 64px |
| syndra | 48 | 64px |
| tryndamere | 48 | 96px |
| vayne | 64 | 64px |
| veigar | 48 | 64px |
| vi | 48 | 64px |
| xinzhao | 48 | 96px |

总计 1376 张关键帧（含特殊姿态与原始关键帧）。

## 高清图集（v2.0.8）

所有原稿分别以 2 倍常规和 4 倍近原尺寸采样密度导出，保留原有逻辑格、动作根点、英雄显示比例和技能机制。64/96px 逻辑格对应 128/192px 常规 PNG 图集，以及 256/384px 高清无损 WebP 图集；不对旧低分辨率 PNG 插值放大。三处手工步态校正使用原有的镜像与重排规则。原始像素画笔触保留，角色渲染使用高质量缩放，地图及普通小兵仍保持原像素纹理采样。游戏主画布和英雄图层采用受像素预算约束的高清 backing buffer；显示尺寸、镜头视野、点击坐标与原逻辑保持一致。

高清图集只按选中的英雄或对局名册加载，限制解码内存和高清帧缓存，不增加大厅首屏下载量。大预览采用 2× backing canvas。

全量复现：`python scripts/build-all-hero-v2-sprites.py` 和 `python scripts/build-all-hero-v2-sprites.py --detail`（Pillow）。各英雄历史说明中的原生格大小为初版 V2 导出规格，现行规格以上述常规及高清密度为准。
