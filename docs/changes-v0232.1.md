# V0.23.2.1 修改文件清单

基于用户提供的 development preview；没有删除原文件。机器可读完整清单见 `changes-v0232.1.json`。

## 代码变化

- `App.vue`：独立图片草稿新建、覆盖确认、单次历史记录、队列/证明失效与自动保存；目标容量限制。
- `ImageImporter.vue`：统一裁剪状态、真实源范围叠框、背景预处理、模式切换重置手动色、双应用入口。
- `image-conversion.ts`：所有单色背景采用边缘四连通，确定性六色聚类，按导出整数RGB归类。
- `image-geometry.ts`（新增）：鼠标映射、矩形裁剪、比例/边界/目标范围。
- `image-workflow.ts`（新增）：转换结果准入验证、深复制、清空旧队列和参考路径。
- `safe-image.ts`：PNG/JPEG/WebP有限头解析、EXIF方向、MIME/容量/分辨率/解码失败提示。
- `style.css`：图片工作区工具、统计及双应用按钮布局。
- `tests/image-conversion.test.mjs`：只替换绝对TypeScript导入为项目本地依赖；原断言不变。
- 新增56项测试，涵盖转换缺陷、裁剪、头解析、应用历史、真实样例与保护文件。
- package和lock版本同步为合法SemVer `0.23.2+fix.1`，增加保护检查命令；开发依赖完整安装。
- 新增Windows/Ubuntu CI矩阵（尚未远端运行）；复用既有生成器/求解器。

## 已有文件修改（精确列表）

- `README.md`
- `editor/README.md`
- `editor/src/App.vue`
- `editor/src/ImageImporter.vue`
- `editor/src/image-conversion.ts`
- `editor/src/safe-image.ts`
- `editor/src/style.css`
- `package-lock.json`
- `package.json`
- `tests/image-conversion.test.mjs`

## 新增文件（精确列表）

- `.github/workflows/verify.yml`
- `dist/assets/editor-C5EvvcXL.js`
- `dist/assets/editor-CPkb0-NJ.css`
- `dist/assets/game-B2nkRMj4.js`
- `dist/assets/index-f26bjwap.js`
- `dist/assets/queue.worker-fqQxdoD9.js`
- `dist/assets/solver.worker-Cqi6U-sp.js`
- `dist/editor/index.html`
- `dist/game/index.html`
- `dist/index.html`
- `dist/levels/index.json`
- `dist/levels/level-01.json`
- `dist/levels/level-02.json`
- `dist/levels/level-03.json`
- `dist/levels/level-04.json`
- `dist/levels/level-05.json`
- `dist/levels/level-06.json`
- `dist/levels/level-07.json`
- `dist/levels/level-08.json`
- `dist/levels/level-09.json`
- `dist/levels/level-10.json`
- `dist/levels/level-11.json`
- `dist/levels/level-12.json`
- `dist/levels/level-13.json`
- `dist/levels/level-14.json`
- `dist/levels/level-15.json`
- `dist/levels/level-16.json`
- `dist/levels/level-17.json`
- `dist/levels/level-18.json`
- `dist/levels/level-19.json`
- `dist/levels/level-20.json`
- `dist/levels/level-21.json`
- `dist/levels/level-22.json`
- `dist/levels/level-23.json`
- `dist/levels/level-24.json`
- `dist/levels/level-25.json`
- `dist/levels/level-26.json`
- `dist/levels/level-27.json`
- `dist/levels/level-28.json`
- `dist/levels/level-29.json`
- `dist/levels/level-30.json`
- `dist/levels/level.schema.json`
- `docs/README-v0231-history.md`
- `docs/acceptance/README.md`
- `docs/acceptance/browser-events.json`
- `docs/acceptance/console-errors.json`
- `docs/acceptance/corrupt-image.jpg`
- `docs/acceptance/crop-cover.jpg`
- `docs/acceptance/editor-final-full.jpg`
- `docs/acceptance/editor-final.jpg`
- `docs/acceptance/editor-level31.jpg`
- `docs/acceptance/environment-and-status.json`
- `docs/acceptance/game-full-path-final.json`
- `docs/acceptance/game-full-path.json`
- `docs/acceptance/game-midpoint.jpg`
- `docs/acceptance/game-replay-events-settled.json`
- `docs/acceptance/game-replay-events.json`
- `docs/acceptance/game-replay-interruption.jpg`
- `docs/acceptance/game-start.jpg`
- `docs/acceptance/game-win-final-state.txt`
- `docs/acceptance/game-win-final.jpg`
- `docs/acceptance/game-win-state.txt`
- `docs/acceptance/game-win.jpg`
- `docs/acceptance/image-import-final.jpg`
- `docs/acceptance/level31-replay-check.txt`
- `docs/acceptance/level31-replay-report.json`
- `docs/acceptance/npm-build-windows.txt`
- `docs/acceptance/npm-ci-windows.txt`
- `docs/acceptance/npm-test-windows.txt`
- `docs/acceptance/official-30-browser.json`
- `docs/acceptance/official-levels-check.txt`
- `docs/acceptance/overwrite-confirm.jpg`
- `docs/acceptance/production-http-smoke.json`
- `docs/acceptance/protected-check.txt`
- `docs/changes-v0232.1.json`
- `docs/changes-v0232.1.md`
- `docs/original-tests-and-runtime-integrity.json`
- `docs/protected-sha256-report.md`
- `docs/protected-v0231-baseline.json`
- `editor/src/image-geometry.ts`
- `editor/src/image-workflow.ts`
- `examples/image-import/A-fox/conversion-screen-final.jpg`
- `examples/image-import/A-fox/conversion-screen.jpg`
- `examples/image-import/A-fox/conversion.json`
- `examples/image-import/A-fox/converted.draft.json`
- `examples/image-import/A-fox/fox.png`
- `examples/image-import/A-fox/original.png`
- `examples/image-import/A-fox/parameters.json`
- `examples/image-import/A-fox/pixels.png`
- `examples/image-import/A-fox/preview.png`
- `examples/image-import/A-fox/statistics.json`
- `examples/image-import/B-rabbit/conversion-screen.jpg`
- `examples/image-import/B-rabbit/conversion.json`
- `examples/image-import/B-rabbit/converted.draft.json`
- `examples/image-import/B-rabbit/original.png`
- `examples/image-import/B-rabbit/parameters.json`
- `examples/image-import/B-rabbit/pixels.png`
- `examples/image-import/B-rabbit/preview.png`
- `examples/image-import/B-rabbit/rabbit.jpg`
- `examples/image-import/B-rabbit/statistics.json`
- `examples/image-import/C-parrot/conversion-screen.jpg`
- `examples/image-import/C-parrot/conversion.json`
- `examples/image-import/C-parrot/converted.draft.json`
- `examples/image-import/C-parrot/original.png`
- `examples/image-import/C-parrot/parameters.json`
- `examples/image-import/C-parrot/parrot.webp`
- `examples/image-import/C-parrot/pixels.png`
- `examples/image-import/C-parrot/preview.png`
- `examples/image-import/C-parrot/statistics.json`
- `examples/image-import/README.md`
- `examples/image-import/provenance.json`
- `examples/level-31/README.md`
- `examples/level-31/level-31.draft.json`
- `examples/level-31/level-31.level.json`
- `examples/level-31/solution.json`
- `scripts/verify-image-samples.mjs`
- `scripts/verify-protected.mjs`
- `tests/image-acceptance.test.mjs`
- `tests/image-geometry.test.mjs`
- `tests/image-regressions.test.mjs`
- `tests/image-workflow.test.mjs`
- `tests/load-typescript.mjs`
- `tests/safe-image.test.mjs`

## 保持不变

原30关、目录及schema、共享核心和正式协议共39文件与V0.23.1字节一致；原135测试、游戏客户端、生成和求解Worker保持不变。`dist/`是本次成功生产构建的生成物。

## Git

工程与父目录不存在Git仓库，因此未创建提交；未初始化新仓库。
