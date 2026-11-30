# 队列优化工具

在保留 V0.25.0 Git 历史的研发工程里，使用 Node.js 22.12 及以上版本，先运行 `npm ci`。当前交付选定的前十关位于 `campaign/v0251/stage1/levels/`。百关原始快照在 `campaign/v0251/baseline/release-v0250.json`。原始通关证明、全部球、动物映射和校验值保存在快照中。

## 单关试验

```powershell
npm run queue:optimize -- 1 --out scratch/intro --attempts 140 --budget 1200 --score 15:25 --rate 0.70:0.95 --seed 25101401 --screen-runs 48 --shortlist 4 --cancel-file scratch/stop.flag
```

`--score` 和 `--rate` 给出闭区间。胜率以 0–1 表示。预算的单位为共享求解器每次主搜索的节点上限，沿用引擎自身的动态绑定安全探查。达到预算且没有证据的候选记作 `unknown`。最大尝试次数包括不合法和重复排列。进度日志输出关卡、尝试次数和筛选指标。创建取消标记后会在下一个候选边界停止；Ctrl+C 可终止正在执行的进程。已写入的候选和报告保留。

每关目录中的 `progress.json` 保存尝试指纹、验证状态及筛选记录，`candidate-*.json` 保存候选关卡、独立证明和局部分支分析，`selected.json` 是单次搜索的推荐结果。可用 `--carry 文件` 把已保存候选带入下一轮。指定新的输出目录可以保留旧实验。批量命令 `node scripts/v0251/pool.mjs optimize 1-10 4 --out scratch/ten` 以四个工作进程独立试验。优化工具默认写研发候选目录，导出候选并不会切换已发布目录。阶段一使用的最终队列另行冻结。

## 生成与筛选

工具可以沿原证明的取球次序分组，也可以用现有吸附结算试排更容易释放的组合，再分配至四列。初始候选包含局部打乱、保留部分原版阻塞段等布局。后续候选执行同列相邻或跨行交换、跨列交换、跨列移动、静态绑定伙伴的位置调整。每个布局都与原始球记录逐项比较。相同布局记录为重复；合法布局再进入共享引擎五槽求解。预算耗尽、确定无解、协议不合法分别记录。

快速筛选使用少量实际策略试验、证明路径压力和抽样决策结果。筛选指标只用于提名候选。精筛对候选运行原有分支分析、三步前瞻和 V2 计分；最后把入围队列放到同一筛选种子上，每种策略完整执行 1,000 局。选择时同时考虑难度和胜率区间、开局容错、第 5 和 10 关的节奏。评分模块和权重沿用 V0.25.0。编辑器、玩家运行时均不加载此优化工具。

## 独立复核与构建

1. `node scripts/v0251/pool.mjs baseline 1-100 6` 验证原版证明，复算原版 V2 及两组四策略。历史分支分类与当前证明指纹和路径逐项匹配，再用当前引擎回放及重新测得的策略成绩计算评分。
2. `node scripts/v0251/pool.mjs evaluate 1-10 4 --sources search,refinement,polish,intro,strategy,arc,finish --limit 5` 用筛选组复算指定目录内的入围者。每次实验实际评过的候选在 `campaign/v0251/audits/search`。
3. `node scripts/v0251/freeze.mjs` 在尚未冻结的工作目录选定前十关并导出 JSON。已冻结的阶段会拒绝覆盖。固定种子的比较必须使用相同引擎版本、配置与候选集。
4. `node scripts/v0251/pool.mjs evaluate 1-10 4 --group holdout` 只读取冻结清单，用独立种子复核。`npm run build:player` 构建原发布包；`npm run build:stage1` 单独生成 `stage1-dist/`。`node scripts/v0251/report.mjs` 校验全部 100 个正式资源及证明并导出 CSV 与 JSON；`python scripts/v0251/curve.py` 生成离线可打开的可视化报告。
5. `npm test` 和 `npm run verify:protected` 检查自动化与保护文件。浏览器验收使用 `STAGE1_ACCEPTANCE=1`、独立的 `OFFLINE_REPORT_DIR` 和 `npm run verify:offline`。存档跨版本验证运行 `node scripts/v0251/save-upgrade.mjs`。

复核时每个关号派生种子为 `(组种子 + 关号 × 65537) mod 2³²`。筛选组为 25101401，独立组为 18421993。快速搜索的布局和小样本使用各轮记录的其他搜索种子。详细表保存各关实际派生值。两组样本分别计算，数据代表算法策略表现。
