# 口袋动物捕捉 V1.2.0 Stage3.3

独立审阅版。没有修改正式目录、玩家数据、广告或好友成绩。候选文件不用于线上分发。原关顺序不变，新增编号 176—210 各分类依次为 26—30。第 179 关显示为龙猫。第 185、192、194 关使用驯鹿、金枪鱼和海胆。

## 试玩

解压整个交付包，双击根目录 index.html 进入验收手册，或直接打开 web/index.html。浏览器无需本地服务器。微信开发者工具导入 wechat 目录。不要把包含证据与通关答案的审阅包当作生产构建上传。两端都能按名称、关号定位，查看分档、原生图、证明和 210 关曲线。新增 35 关可玩。旧 175 关供查阅，源数据和证明全部保留。

建议先玩 210、204、184、182、194、207。按日常操作选择颜色球，记录是否能预判双选所需空间，失误后有无补救选择，手机实际显示能否辨认。网页保存备注后回到选关点击导出，微信支持复制完整或分段记录。两端的验收备注相互独立。

## 找到材料

- reports/difficulty.md 与 difficulty-35.csv 为风险说明和完整难度分析，curve-210.csv 为七类总表。manual-35.csv 预留人工记录。
- reports/boards 包含新画总览、分类全图、相似物种对照及完整曲线。art-35.csv 和 art-check.json 对应原图与色差核查。
- candidate-210/index.json 的 displayOrder 是全局关号，categoryOrder 是分类内编号。源文件路径相对此目录。frozen-175 与 Stage3.2 存档逐字节一致。
- candidate-210/new-35 下的 art 提供原生透明图、矩阵及 12 倍预览，data 包含协议关卡、证明和统计，analysis/new 保存 70 份正式模拟组日志以及对应评分证据，paths/results 提供每步候选和开局分支。
- reports/verify-210.json 保存共享引擎逐关重放结果。reports/results.md 分开列出离线、开发者工具与真机状态。reports/protection.md 与 protected-code.json 记录基线与工程保护。
- reports/stage4-80.csv 为后续高清图和剪影工作清单，四个已有样例保留。当前未启动后续制作或 Stage3.4 正式冻结。
- reports/git.txt 为本次提交，development 保存增量源文件。重建需要在原研发工程相同路径使用该提交及对应依赖。独立试玩与数据复验不需要研发工作区。

## 独立复验

可在解压根目录运行 `node candidate-210/verify-210.mjs`，本轮使用 Node.js 24。内置校验程序只读，核对候选目录清单、原 175 关索引、分组日志、V2 评分、关卡指纹及五槽证明，输出 JSON。最外层 SHA256SUMS.txt 覆盖交付目录其他文件。在首次导入前比对，避免开发者工具自动新增的本地配置干扰文件数量。

## 开发复核

从仓库根目录执行。需要原仓库依赖、Python 3、Pillow 与本地 Chrome。先使用单独目录保留上一份交付，生成过程仅应针对独立的验收目录。

1. `python -B -X utf8 samples/v1330/prepare.py freeze` 核对原压缩包与冻结目录，复制已验证的原 175 关，核查 35 份像素资源。
2. `node samples/v1330/analysis/audit.mjs` 读取已生成的模拟原始证据。需要重新测量决策路径时使用 `node samples/v1330/paths/measure.mjs`。实际策略重测见 analysis/README.md。
3. `node samples/v1330/catalog.mjs` 核查两组种子及逐局记录，再执行 `node samples/v1330/assemble.mjs` 输出候选以及独立校验程序。
4. `python -B -X utf8 samples/v1330/report.py` 关联 Stage4.1 清单并生成报表，`node samples/v1330/boards.mjs` 生成各组对照图。
5. web 和 wx 的构建与测试步骤见各自说明。生成后以 `npm test`、`npm run test:wechat` 核查原仓库回归。测试输出目录和本次开发者工具的本地抽测记录只用于本轮，不应作为以后测试结果。
