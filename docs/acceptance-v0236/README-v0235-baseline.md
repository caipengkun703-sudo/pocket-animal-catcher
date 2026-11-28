# 动物捕捉器 V0.23.5

基于 V0.23.4 正式版增量开发，新增关卡分析工作区：真实引擎回放、槽位压力、分支可解性、三种模拟策略、可解释评分、多关卡对比及独立 JSON 报告。Windows 实测343项测试全部通过（原283项保留，新增60项），生产构建成功，30项验收通过，39个受保护文件保持原字节。仅完成V0.23.5，未进入V0.23.6。

## 本地启动

Node.js 22.12+。本次实测 Windows 11 / Node 24.22.0 / npm 11.19.1。解压进入本文件所在目录，在PowerShell运行：

```powershell
npm.cmd ci
npm.cmd run dev
```

编辑器 http://127.0.0.1:5173/editor/ ，正式游戏 http://127.0.0.1:5173/game/ 。端口占用时以终端输出为准；不要直接双击HTML。ZIP包含已构建dist，不包含node_modules。重新执行npm ci前先停止本工程运行的Vite，避免Windows锁住esbuild.exe。

```powershell
npm.cmd test
npm.cmd run build
npm.cmd run verify:protected
npm.cmd run verify:levels
npm.cmd run verify:manual
npm.cmd run verify:bonds
node scripts/verify-browser-bonds.mjs
npm.cmd run verify:analysis
npm.cmd run verify:browser-analysis
npm.cmd run preview
```

生产预览默认 http://127.0.0.1:4173/editor/ 。Linux/macOS命令使用npm代替npm.cmd；本次未实际运行这些系统的验收。

## 使用关卡分析

1. 从“导入”选择合法草稿，例如 `examples/v0234-C/level.draft.json`。保持正式协议通过；若JSON尚未应用，先处理待应用内容。
2. 可先使用原有“共享规则求解”取得当前修订证明，再进入“关卡分析”点击“载入当前通关证明”；也可直接“开始分析”，由现有求解器搜索路径。
3. 快速模式适合初看，深度模式默认分支5000/总预算300000、每种策略50次。可以调整节点预算、模拟次数、种子和合计100的五项评分权重。
4. 使用数字步骤、滑块、前后按钮、0.5/1/2倍播放、压力图或事件按钮定位。画布、四列队列及五槽均来自真实引擎稳定状态。
5. 依次分析多个草稿，再在“关卡对比”勾选结果。比较缓存仅本会话最近20份；刷新后需要重新分析。
6. “导出分析报告”下载独立JSON，不改变正式关卡协议。修改像素、队列、绑定或规则后旧分析立即失效；任务可取消并查看/导出部分结果。

未知分支不等于错误或安全。覆盖率不足90%不评级，90%至不足100%标记有限置信。评分只描述指定通关路径和相邻分支，初始权重尚未用真实玩家数据校准；模拟胜率仅代表算法策略表现。评分不是正式导出的强制门槛。

原共享引擎不提供动画瞬时峰值，界面明确展示稳定占用及入槽需求上界。必要证明回放和单次不可切片引擎调用可能超出预算，报告列出超额，随后停止新工作。详见公式与限制说明。

## 验收样例及报告

| 样例 | 草稿路径 | 像素/球 | 通关步数 | 深度评分 | 分支覆盖率 |
|---|---|---|---:|---:|---:|
| 手动31关 | examples/level-31-manual-final/level.draft.json |555/62|59|20|100%|
| A 无绑定 | examples/v0234-A/level.draft.json |555/62|62|20|100%|
| B 静态绑定 | examples/v0234-B/level.draft.json |555/62|60|18|100%|
| C 混合绑定 | examples/v0234-C/level.draft.json |555/62|57|17|100%|

四个深度报告与原30关基础报告位于 `examples/analysis/`，索引含每个报告SHA、覆盖率及实际模拟次数。基础报告第10、20、23–30关因快速预算覆盖不足而不评级，部分模拟未完成；所有未知状态如实保留，可提高预算重分析。重新生成全部报告：

```powershell
npm.cmd run analyze:samples
```

导入会分配独立草稿ID，编号冲突时避让；不会覆盖正式30关。IndexedDB按浏览器及完整源地址（含端口）隔离，请使用草稿导入导出迁移。正式游戏存档与编辑器试玩/分析隔离。

## 目录与交付证据

- `packages/analysis/`：独立版本化分析、评分、类型声明；仅调用原共享引擎。
- `editor/src/AnalysisWorkspace.vue`、`ReplayBoard.vue`、`analysis.worker.ts`：分析界面、只读画布、后台任务。
- `packages/core/`、`packages/level-format/`、`levels/`：受保护核心、正式协议及原30关，均未改动。
- `tests/analysis-*.mjs`、`scripts/*analysis*.mjs`：新增测试、批量报告及保存证据复查。
- `examples/analysis/`：30份基础与4份深度报告，以及小型分支夹具。
- `docs/acceptance-v0235/`：本次日志、截图、报告和SHA证据。
- `dist/`：生产构建；`git-history/`：完整历史bundle及恢复说明。

[30项验收](docs/acceptance-v0235/REPORT.md) · [浏览器记录](docs/acceptance-v0235/BROWSER.md) · [测试与构建](docs/acceptance-v0235/TESTS.md) · [评分公式](docs/acceptance-v0235/SCORING.md) · [引擎接口](docs/acceptance-v0235/ENGINE-API.md) · [已知限制](docs/acceptance-v0235/KNOWN_ISSUES.md) · [修改清单](docs/acceptance-v0235/CHANGES.md) · [保护文件哈希](docs/acceptance-v0235/protected-sha256.json)

`verify:browser-analysis`复查已保存的真实浏览器证据，不自动驱动浏览器。旧版本文档和截图是历史证据，保留在原目录；上版README另存为docs/README-v0234-final-history.md。

MANIFEST.sha256覆盖ZIP全部文件（自身除外）。压缩包同目录提供.sha256及.report.json。Git历史元数据、bundle和打包清单在最终源提交之后生成，避免提交哈希自引用。
