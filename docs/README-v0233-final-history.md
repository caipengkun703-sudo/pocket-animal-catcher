# 动物捕捉器 V0.23.3

本版完成捕捉球可视化队列编辑的缺陷修复与正式验收。2026-11-26 在 Windows 11、Node 24.22.0、npm 11.19.1 和实际 Chromium 浏览器完成验证：**240/240 测试通过、生产构建成功、39/39 受保护文件与 V0.23.1 基线相同**。基于用户提供的 V0.23.3 preview 增量修改，没有重建工程或改动共享玩法。

555 像素、62 球的手动编排第 31 关已通过正式协议、默认五槽无道具求解和实际独立试玩，59 步全部与共享引擎逐步重放一致。第 31 关只保存在样例目录，未加入正式 30 关目录。本阶段到此停止，等待验收；没有开发 V0.23.4 绑定球编辑。

## 启动

需要 Node.js 22.12+。在解压后的项目根目录执行：

```sh
npm ci
npm run dev
```

打开 http://127.0.0.1:5173/editor/ 。Windows 如果执行策略阻止 npm.ps1，请使用 `npm.cmd ci` 和 `npm.cmd run dev`。使用项目本地 TypeScript/vue-tsc，无需安装全局版本。部署环境若设置了 NODE_ENV=production，请用 `npm ci --include=dev` 安装类型检查和测试依赖。

默认端口被占用时可运行 `npm run dev -- --port 5193`。本次开发验收使用 5193，生产预览使用 4193，临时服务已停止。草稿按浏览器及网址/端口隔离，换端口时通过草稿文件迁移。单击顶部“导入”，选择 `examples/level-31-manual-final/level.draft.json` 即可复现最终样例。

```sh
npm test                   # 240项：原203项 + 新增37项，无跳过
npm run verify:protected   # 39个受保护文件的SHA-256
npm run verify:levels      # 原30关共享规则求解
npm run verify:manual      # 本次59步浏览器记录与共享引擎逐步比较
npm run build              # vue-tsc --noEmit + Vite
npm run preview            # http://127.0.0.1:4173/editor/
```

ZIP 包含完整源码、锁文件、样例、测试、报告、截图及 `dist/`，不包含 `node_modules`。请使用 HTTP 服务，不要双击模块 HTML。

## 队列工作区

进入“捕捉球队列”标签，可查看四列全部捕捉球、前三排和后续补位区域，以及六色像素/容量/差额统计。

- 按住球拖动到插入区域，或其他球的上半部/下半部；支持同列、跨列、空列及末尾。靠近滚动区边缘自动滚动。Esc、失去焦点或松开到队列外取消；单击只选择，不修改队列。
- 方向按钮移动选中球；可新增、复制、删除，修改六色索引和 1–12 的整数容量。
- 拆分容量用逗号分隔，总和必须守恒；同色不同球可合并，总容量不得超过 12，保留选中球原位置与 ID。
- 已有绑定关系不能删除、拆分或合并，也不能移动到绑定伙伴所在列。复制只复制颜色及容量，不复制绑定。没有添加绑定编辑功能。
- 每次提交是一个完整撤销记录，自动保存到独立 IndexedDB 草稿库。刷新恢复关卡数据；撤销历史和求解证明仅在当前页面有效。
- 重新生成非空队列需要覆盖确认，可一次撤销。正式关卡源文件只读，编辑会产生独立草稿。
- 修改队列、像素、规则或待应用 JSON 会清除旧求解结果。过期 Worker 结果及错误都不能污染新草稿修订。
- 正式导出需同时通过严格协议和当前修订的无道具求解重放；协议通过但未求解时可“调试试玩”。不合法关卡的求解、试玩及正式导出均被拦截，草稿仍可保存。

画布、JSON、调色板、像素统计、草稿管理和图片导入原有功能继续保留。快捷键：Ctrl+Z 撤销、Ctrl+Y/Ctrl+Shift+Z 重做、Ctrl+S 保存；B/E/F/I 为画笔/橡皮/填充/吸管。

## 交付内容

- [24项逐项验收结果、浏览器记录、测试与构建报告](docs/acceptance-v0233/README.md)
- [完整手动编排关卡：正式JSON、草稿、59步实际通关记录](examples/level-31-manual-final/README.md)
- [本版修改文件清单](docs/changes-v0233.md)
- [39个受保护文件与实际V0.23.1 ZIP的哈希比较](docs/acceptance-v0233/protected-sha256.json)
- [原203项测试文件字节一致性报告](docs/acceptance-v0233/original-tests-integrity.json)
- [历史图片转换样例：狐狸PNG、白兔JPEG、鹦鹉WebP](examples/image-import/README.md)

![本版生产构建实际截图](docs/acceptance-v0233/15-production-overview.jpg)

## 目录

```text
animal-catcher-v0233/
├─ editor/src/                 Vue工作台、画布、图片与队列编辑器
│  ├─ QueueEditor.vue          四列可视化队列与鼠标拖动
│  ├─ queue-edit.mjs           preview已有队列操作模块（未改）
│  ├─ queue-drag.mjs           可测试的拖拽提交/取消状态
│  ├─ editor-jobs.mjs          Worker生命周期、生成确认、正式导出门禁
│  └─ App.vue                 共用草稿状态、历史、保存、求解
├─ packages/                   既有核心、正式协议、草稿模型、存储
├─ levels/                     原30关及正式协议（未改）
├─ game/                       原客户端源文件（未改）
├─ tests/                      全部原测试与37项新增测试
├─ examples/level-31-manual/    preview原样例，保留其历史状态说明
├─ examples/level-31-manual-final/ 本次通过可视化操作完成的正式样例
├─ examples/image-import/      继承的真实图片样例
├─ docs/acceptance-v0233/       本次报告、原始日志、实际截图
├─ scripts/verify-manual-sample.mjs 可复查的59步比对
└─ dist/                       本版成功生产构建
```

## 已知问题与未验证范围

本轮要求的24项验收均已完成，无阻塞项。实际验证环境为 Windows/Chromium；没有宣称 Linux、Firefox 或 Safari 已实机验证。仓库保留 Windows/Ubuntu CI 矩阵，但本次未连接远端运行 CI。本目录及父目录没有 Git 仓库，因此未创建提交。

游戏每步等待动画结算后重放；提前连续点击可能影响既有动态绑定时机，此行为属于受保护客户端，本版没有修改。宿主 Electron 在独立游戏窗口输出过两条 preload 错误，来源为 `node:electron/js2c/sandbox_bundle`；编辑器与生产页面无应用错误，独立游戏完整通关。原始日志保留在验收目录。

npm 11 对 esbuild 安装脚本显示 allowScripts 提醒，但 npm ci 退出0，所需二进制可用，类型检查和生产构建实际成功；没有降低安装校验。浏览器本地存储被清理会丢失草稿，建议导出备份。

为满足39文件保护要求，核心规则名、协议版本和冻结源文件里的历史版本字样保持不变。应用包、编辑器及运行中的游戏页面标题统一为 V0.23.3；Vite 仅转换游戏 HTML 标题，不改变受保护源文件或玩法。

`docs/acceptance/`、`docs/v0233-preview/`、`docs/README-v0233-preview-history.md` 等是原始历史资料，保留当时失败与未完成的真实记录；本版验收以 `docs/acceptance-v0233/` 为准。
