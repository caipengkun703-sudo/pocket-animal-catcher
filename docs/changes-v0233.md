# V0.23.3 修改文件清单

基于用户提供的 V0.23.3 preview 增量修复。输入ZIP SHA-256：`a9beace89ebc3a258b0d9838e02c4bedea005eab40e1017a0177de64ea224630`。

- QueueEditor.vue：修复真实拖拽；指针捕获、阈值、取消、落点和边缘滚动；重置过期合并目标；可访问名称。
- App.vue：队列布局、Worker任务/修订号检查、生成覆盖确认、正式导出门禁、版本和状态文案。
- style.css：队列全宽、属性区布局、隐藏文件输入横向溢出修复。
- editor/index.html、package.json、package-lock.json：V0.23.3版本；npm包名animal-catcher-editor；添加verify:manual命令。
- vite.config.ts：运行时游戏页面标题更新为V0.23.3，受保护HTML源文件不变。
- 新增queue-drag与editor-jobs模块及声明、37项回归测试、59步实际通关复核脚本。
- 新增最终手动关卡、浏览器证据、完整日志与24项验收报告；README更新，原README保留为历史资料。
- dist：成功的本版生产构建；MANIFEST.sha256覆盖交付文件（不自包含）。

原preview的queue-edit.mjs、生成/求解Worker、全部原测试、packages、game及levels源文件未改。没有删除原始文件或修改原断言，没有改动原30关、共享玩法和正式协议。未发现Git仓库，未创建提交。

## 修改文件

- `editor/index.html`
- `editor/src/App.vue`
- `editor/src/QueueEditor.vue`
- `editor/src/style.css`
- `package-lock.json`
- `package.json`
- `README.md`
- `vite.config.ts`

## 新增文件

- `MANIFEST.sha256`
- `docs/README-v0233-preview-history.md`
- `docs/acceptance-v0233/01-queue-62.jpg`
- `docs/acceptance-v0233/02-same-column-drag.jpg`
- `docs/acceptance-v0233/03-capacity-validation.jpg`
- `docs/acceptance-v0233/04-illegal-merge.jpg`
- `docs/acceptance-v0233/05-regenerate-confirm.jpg`
- `docs/acceptance-v0233/06-empty-and-end.jpg`
- `docs/acceptance-v0233/07-binding-protection.jpg`
- `docs/acceptance-v0233/08-final-solver.jpg`
- `docs/acceptance-v0233/09-independent-game-start.jpg`
- `docs/acceptance-v0233/10-independent-game-progress.jpg`
- `docs/acceptance-v0233/11-independent-game-win.jpg`
- `docs/acceptance-v0233/12-roundtrip.jpg`
- `docs/acceptance-v0233/13-final-workspace.jpg`
- `docs/acceptance-v0233/14-production-workspace.jpg`
- `docs/acceptance-v0233/15-production-overview.jpg`
- `docs/acceptance-v0233/README.md`
- `docs/acceptance-v0233/browser-console.json`
- `docs/acceptance-v0233/browser-operations.json`
- `docs/acceptance-v0233/build.log`
- `docs/acceptance-v0233/commands.json`
- `docs/acceptance-v0233/file-diff.json`
- `docs/acceptance-v0233/fixtures/bound-guard.draft.json`
- `docs/acceptance-v0233/game-victory-ax.txt`
- `docs/acceptance-v0233/http-smoke.json`
- `docs/acceptance-v0233/manual-before-refresh.level.json`
- `docs/acceptance-v0233/manual-replay.log`
- `docs/acceptance-v0233/npm-ci.log`
- `docs/acceptance-v0233/npm-test.log`
- `docs/acceptance-v0233/official30-browser-loads.json`
- `docs/acceptance-v0233/original-tests-integrity.json`
- `docs/acceptance-v0233/original30-shared-solve.log`
- `docs/acceptance-v0233/production-browser.json`
- `docs/acceptance-v0233/production-full-page.jpg`
- `docs/acceptance-v0233/protected-sha256.json`
- `docs/acceptance-v0233/protected.log`
- `docs/acceptance-v0233/tests-intermediate.log`
- `docs/acceptance-v0233/visual-json-consistency.json`
- `docs/changes-v0233.md`
- `editor/src/editor-jobs.d.mts`
- `editor/src/editor-jobs.mjs`
- `editor/src/queue-drag.d.mts`
- `editor/src/queue-drag.mjs`
- `examples/level-31-manual-final/README.md`
- `examples/level-31-manual-final/browser-playthrough.json`
- `examples/level-31-manual-final/browser-solver.json`
- `examples/level-31-manual-final/level.draft.json`
- `examples/level-31-manual-final/level.level.json`
- `examples/level-31-manual-final/roundtrip.json`
- `examples/level-31-manual-final/verification.json`
- `scripts/verify-manual-sample.mjs`
- `tests/queue-acceptance.test.mjs`

生产dist文件列表见MANIFEST.sha256；构建证据见docs/acceptance-v0233/build.log。
