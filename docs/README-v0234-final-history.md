# 动物捕捉器 V0.23.4

基于上传的 V0.23.4 development preview 增量修复，已完成本次 Windows 正式验收。283 项自动化测试全部通过，生产构建成功，24 项验收标准通过。样例 C 在真实浏览器中默认五槽、无道具、57 步通关；39 个受保护文件与 V0.23.1 基线逐字节一致。未进入 V0.23.5。

## 启动

Node.js 22.12+，本次实测 Windows 11 / Node 24.22.0 / npm 11.19.1。解压进入本文件所在目录，在 PowerShell 中执行：

```powershell
npm.cmd ci
npm.cmd run dev
```

打开 http://127.0.0.1:5173/editor/ 。游戏为 http://127.0.0.1:5173/game/ 。如果默认端口占用，请使用终端实际输出的地址。不要双击 HTML 以 file:// 方式运行。

```powershell
npm.cmd test
npm.cmd run build
npm.cmd run verify:protected
npm.cmd run verify:levels
npm.cmd run verify:manual
npm.cmd run verify:bonds
node scripts/verify-browser-bonds.mjs
npm.cmd run preview
```

生产预览默认 http://127.0.0.1:4173/editor/ 。ZIP 附有本次生成的 dist；不包含 node_modules，首次运行仍需 npm ci。Linux 使用 npm 替代 npm.cmd；本次没有实际执行 Linux 环境验收，不将 CI 配置等同于运行结果。

## 绑定与规则编辑

导入草稿后切换“捕捉球队列”。开启“绑定编辑模式”，点击两颗不同列的未绑定球建立双向引用。支持定位伙伴、解除绑定、确认后批量清除，以及撤销/重做。拖拽时先退出绑定编辑模式。绑定球删除、拆分、合并受到保护。

队列下方可设置动态绑定预设、触发阈值、历史规则索引和种子。输入未提交时有明确提示；非法提交显示原因并恢复已应用参数。前三关历史规则禁用动态绑定预设，首关规则球容量上限为 8，其余仍为 12。规则操作保留手动队列。有效修改会使旧求解证明失效，正式导出前须重新求解。

IndexedDB 草稿按浏览器和完整源地址（含端口）隔离；开发端口与生产预览端口不会共享草稿。请通过“导出草稿”迁移。正式 30 关保持只读，试玩使用独立临时进度，不改正式存档。

## 样例

从编辑器“导入”选择以下任一文件：

| 样例 | 草稿 | 像素/球 | 静态绑定 | 动态阈值 | 引擎求解/重放 |
|---|---|---|---|---|---|
| A | examples/v0234-A/level.draft.json | 555 / 62 | 无 | 关闭 | 62 步 |
| B | examples/v0234-B/level.draft.json | 555 / 62 | 两对 | 关闭 | 60 步 |
| C | examples/v0234-C/level.draft.json | 555 / 62 | 两对 | 25% / 50% / 70% | 57 步 |

保留预览版样例及其原始引擎证明，未重新伪造像素或队列。C 的本次浏览器正式导出、刷新对比、重导入对比和 57 步实操记录位于 examples/v0234-C/browser/。导入会分配独立草稿 UUID，编号占用时推荐空闲编号；图案、队列、绑定和规则不变。三个样例均未放入 levels/ 正式目录。

## 工程目录

- editor/：Vue 3 + TypeScript 编辑器、Canvas、队列/绑定/规则工作区及 Worker。
- game/：独立游戏客户端。
- packages/：原有共享引擎、正式关卡协议、草稿模型和 IndexedDB 存储。
- levels/：原有 30 关及索引。
- examples/：历史转换样例、第31关以及 A/B/C 验收关卡。
- tests/、scripts/：自动化测试及验证脚本。
- dist/：本次生产构建。
- docs/acceptance-v0234/：本次报告、原始命令日志、截图和保护文件 SHA-256。
- git-history/：完整 Git bundle、基线和提交记录；恢复方式见其中 README。

## 交付证据

- [24项验收结果](docs/acceptance-v0234/REPORT.md)
- [浏览器实际操作及通关记录](docs/acceptance-v0234/BROWSER.md)
- [自动化测试与构建报告](docs/acceptance-v0234/TESTS.md)
- [修改文件清单](docs/acceptance-v0234/CHANGES.md)
- [已知问题与验证边界](docs/acceptance-v0234/KNOWN_ISSUES.md)
- [保护文件哈希](docs/acceptance-v0234/protected-sha256.json)

MANIFEST.sha256 覆盖 ZIP 内文件（自身除外）；ZIP 同目录的 .sha256 与 .report.json 提供压缩包校验。git-history 和清单在提交后生成，避免提交哈希自引用。历史 README、旧报告仍保留并明确标记为历史证据。
