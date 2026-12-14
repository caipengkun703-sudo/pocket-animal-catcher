# 口袋动物捕捉 V1.2.0 Stage2

2026 年 12 月 14 日　·　远古世界和昆虫王国五关样例　·　待人工验收

## 试玩顺序

1. **微信**　用有预览权限的微信扫 [五关临时码](wx/preview.jpg)，依次选择三角龙、七星瓢虫、剑龙、兰花螳螂和霸王龙。用右上角重玩，右下角「本局记录」留存截图。若码过期，用微信开发者工具导入 `wx/dist` 后点「预览」。请勿将样例上传为开发版本或提交审核。该精简包只用于测试核心玩法与画布，不播放声音，不含图鉴原画及答案。
2. **电脑**　直接打开 [index.html](index.html)，可离线选关、重试，点球或按 1–4 选列。「查看手册」可看原画、剪影、关卡配置、分析、通关列号和本局记录。各局只保存在内存中，换关或重来前先记录。
3. **验收**　先独立尝试，之后打开 [review.html](review.html) 核对物种、统计和五槽逐步证明。填写 [验收清单](验收清单.csv)。先记录手机型号、微信版本和局内读数，再记录卡住的步骤及学习后的变化。网页和微信两个入口都没有广告、救援、道具、正式进度或排行榜写入。
4. **编辑器**　使用 V1.1.0 编辑器顶部的「导入」，选择 `data/S01.json` 至 `data/S05.json` 中的单个关卡文件。按独立草稿导入，重复序号由编辑器避让。原生像素可单独从「图片生成」选 `art/S01.png` 等。不要导入放大图、证明或分析文件。五关两种方式均在独立的 Chrome 临时配置中实际导入，逐像素零差异，JSON 的队列、调色板、规则和生成参数一致。[实测记录](audit/editor.json)

## 需要策划判断

- [美术对照](art/overview.png) 展示五张手工编排的六色索引图和对应的图鉴、剪影。图鉴是本阶段按各物种特征单独 AI 原创生成的透明原画，未引入外部网络图片。原稿在 `art/originals`，运行尺寸原画和按其透明通道生成的剪影为 512 × 512。原画用色不限于六色。风格、物种辨识和最终投产需策划确认。
- 现有 V1 实测 46、55、55、54、48 分。S01、S02 符合 ±3，S03–S05 未达分数目标。相同样例的三步前瞻策略胜率逐级降低，尤其 S04、S05 明显变难。原公式的 S05 理论上限低于 79 分，继续追分可能迫使玩家连续选择唯一正确动作。建议先评估可学习性、视觉辨识和容错，再确认是否使用策略胜率辅助定档。未调整公式。
- [实测性能](trial/性能报告.md) 来自桌面 Chrome 真实计时和移动视口，另有 [微信构建的本地输入回放](wx/desktop-checks.json)。开发者工具执行过临时预览。iOS、安卓真机和人工通关时间尚未确认。1,000 格仅有技术夹具验证，最大实际样例为 976 格。真机如出现拥挤或掉帧，建议先缩短横向跨度或下调像素预算再复测，不改共享引擎。
- [分析与回放](analysis/REPORT.md) 包含两组种子、四种策略、历史动物园对照和完整操作序列。原始日志为 `analysis/S0*-A.json.gz` 和 B 组同名文件，路径的列索引为 0–3。手册展示 1–4。每组每种策略 1,000 局，合计 40,000 局，不把候选筛选计入其中。模拟胜率不能替代真人评价。

## 隔离与复现

仓库分支 `feature/v1.2.0-animal-expansion`，基线 `v1.1.0`，提交 `62bc7a249acd309f53a739cc5adc490fd402ef33`。所有新增内容位于 `samples/v120/`。原 125 关与 125 种动物、好友收藏成绩字段及上限均未改变。[保护清单](audit/README.md)　[全量复测](audit/full.final.txt)　[微信专项复测](audit/wechat.final.txt)

解压即可试玩，复现开发脚本需在原仓库基线及锁定依赖上使用 Git 记录中的样例提交，或将包内样例内容还原到 `samples/v120`。从仓库根目录执行以下命令。浏览器测试需要 Chrome，颜色校验使用项目内色彩工具、NumPy 及 Pillow。

```
node samples/v120/analysis/report.mjs
python samples/v120/audit/art.py
node samples/v120/audit/editor.mjs
node samples/v120/trial/build.mjs
node samples/v120/trial/check.mjs
node samples/v120/trial/report.mjs
node samples/v120/wx/build.mjs samples/v120/wx/dist/project.config.json
node samples/v120/wx/verify.mjs
python samples/v120/audit/review.py
node samples/v120/audit/review-check.mjs
```

若需重新执行 40,000 局模拟，先在隔离副本中逐关用 `node samples/v120/analysis/verify.mjs S01 OFFSET INDEX`，将参数换成每个 `data/S0N.stats.json` 内的 selection.offset 与 selection.index，再生成报告。该过程会重新求解并写出证明与计时。没有制作其余 45 关或新岛，没有把样例写入正式目录。
