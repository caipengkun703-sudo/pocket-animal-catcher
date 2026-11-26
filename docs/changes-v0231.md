# V0.23.1 修改文件清单

相对保留的 V0.23.0 压缩包比较；仅在原项目中增量编辑，未新建工程。以下路径均相对项目根目录。

## 修改现有文件

- `README.md`
- `docs/checksums.sha256`
- `docs/known-issues.md`
- `editor/index.html`
- `editor/src/App.vue`
- `editor/src/style.css`
- `index.html`
- `package-lock.json`
- `package.json`

## 新增文件

- `docs/changes-v0231.md`
- `docs/draft-protocol.md`
- `docs/known-issues-v0230.md`
- `docs/screenshots/v0231-editor.jpg`
- `docs/screenshots/v0231-game-preview.jpg`
- `docs/screenshots/v0231-invalidated.jpg`
- `docs/screenshots/v0231-validation.jpg`
- `docs/test-results-v0231.md`
- `docs/v0231-build-output.txt`
- `docs/v0231-immutability.json`
- `docs/v0231-test-output.txt`
- `editor/src/CommitInput.vue`
- `editor/src/PixelCanvas.vue`
- `editor/src/queue.worker.ts`
- `examples/mint-cat.draft.json`
- `examples/mint-cat.level.json`
- `packages/draft-storage/index.d.ts`
- `packages/draft-storage/index.js`
- `packages/editor-model/index.d.ts`
- `packages/editor-model/index.js`
- `tests/draft-storage.test.mjs`
- `tests/editor-model.test.mjs`

## 原文件删除

无。

## 变更说明

- `editor/src/App.vue`：正式/草稿管理、统一数据状态、历史、导入导出、校验门禁和保存状态。
- `editor/src/style.css`：PC 三栏画布工作台布局。
- `PixelCanvas.vue`：复用 Canvas 2D 预览方式，增加实际指针编辑、镜像、填充、缩放与网格。
- `CommitInput.vue`：属性编辑缓冲，避免异步保存重绘覆盖输入。
- `packages/editor-model`：独立草稿结构和纯画布/状态函数。
- `packages/draft-storage`：IndexedDB、本地版本冲突及自动保存协调。
- `queue.worker.ts`：调用原生成器，不重新实现求解或规则。
- 依赖只新增测试用 `fake-indexeddb`；包版本改为 0.23.1。
- `dist/` 为重新构建生成结果，不逐项列入手写源码清单；交付包包含它。

原 30 关及目录/Schema、共享核心、正式协议校验器、游戏客户端、正式存档模块和旧测试共 45 个基线文件逐字节未修改。原 `solver.worker.ts` 同样与 V0.23.0 包一致。原桌面 HTML 与备份未覆盖，旧 ZIP 保留。

本地无 Git 仓库，因此没有提交哈希。新版本压缩包为同级 `animal-catcher-v0231.zip`，不包含 `node_modules`。
