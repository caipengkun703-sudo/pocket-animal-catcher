# 修改文件清单

基于上传V0.23.4预览版。原30关、共享引擎、正式协议、游戏客户端、原测试与锁文件未改。机器可读清单及已修改源文件前后SHA-256见 modified-files.json。

## 代码修复

| 文件 | 修改原因 |
|---|---|
|editor/src/RuleEditor.vue|提交校验回退、已应用/未应用提示、前三关预设禁用、表单可访问标签及布局。|
|editor/src/rule-form.mjs、rule-form.d.mts|复用现有规则校验，产生原子提交结果及恢复字段。|
|editor/src/QueueEditor.vue|定位/完成绑定时清理未完成选择；连线稳定标识；首关容量输入上限8。|
|editor/src/style.css|绑定SVG覆盖层按队列区域对齐及裁剪。|
|editor/src/queue-edit.mjs、queue-edit.d.mts|新增关卡上下文入口，复用现有规则验证首关上限，原队列操作算法保持。|
|editor/src/App.vue|队列操作接入上述关卡级入口，仍使用原统一修改/历史/求解失效流程。|
|tests/bond-acceptance.test.mjs|新增19项回归，未改原测试。|
|scripts/verify-browser-bonds.mjs|把实际浏览器逐步观察与原共享引擎独立比较。|
|README.md|启动、验证、样例和本次证据说明。|
|.gitignore|忽略提交后生成的Git交付资料和MANIFEST，避免提交哈希自引用。MANIFEST仍附于ZIP。|

## 本次新增或修改的文件

- `.gitignore`（修改）
- `README.md`（修改）
- `docs/README-v0234-preview-history.md`（新增）
- `docs/acceptance-v0234/01-initial-binding.jpg`（新增）
- `docs/acceptance-v0234/02-invalid-threshold-before-fix.jpg`（新增）
- `docs/acceptance-v0234/03-invalid-threshold-restored.jpg`（新增）
- `docs/acceptance-v0234/04-long-queue-bottom.jpg`（新增）
- `docs/acceptance-v0234/05-resized-binding-lines.jpg`（新增）
- `docs/acceptance-v0234/06-clear-confirm.jpg`（新增）
- `docs/acceptance-v0234/07-threshold-validation.jpg`（新增）
- `docs/acceptance-v0234/08-first-level-capacity.jpg`（新增）
- `docs/acceptance-v0234/09-dangling-protection.jpg`（新增）
- `docs/acceptance-v0234/10-mixed-editor-solved.jpg`（新增）
- `docs/acceptance-v0234/11-mixed-game-start.jpg`（新增）
- `docs/acceptance-v0234/12-one-free-slot.jpg`（新增）
- `docs/acceptance-v0234/13-mixed-game-win.jpg`（新增）
- `docs/acceptance-v0234/14-reimported-C.jpg`（新增）
- `docs/acceptance-v0234/15-production-editor.jpg`（新增）
- `docs/acceptance-v0234/16-production-editor-final.jpg`（新增）
- `docs/acceptance-v0234/BROWSER.md`（新增）
- `docs/acceptance-v0234/CHANGES.md`（新增）
- `docs/acceptance-v0234/KNOWN_ISSUES.md`（新增）
- `docs/acceptance-v0234/REPORT.md`（新增）
- `docs/acceptance-v0234/TESTS.md`（新增）
- `docs/acceptance-v0234/binding-refresh.json`（新增）
- `docs/acceptance-v0234/browser-operations.json`（新增）
- `docs/acceptance-v0234/commands.json`（新增）
- `docs/acceptance-v0234/dev-console.json`（新增）
- `docs/acceptance-v0234/fixtures/dangling.draft.json`（新增）
- `docs/acceptance-v0234/game-step-10.jpg`（新增）
- `docs/acceptance-v0234/game-step-13.jpg`（新增）
- `docs/acceptance-v0234/game-step-26.jpg`（新增）
- `docs/acceptance-v0234/game-step-37.jpg`（新增）
- `docs/acceptance-v0234/game-step-7.jpg`（新增）
- `docs/acceptance-v0234/line-geometry.json`（新增）
- `docs/acceptance-v0234/modified-files.json`（新增）
- `docs/acceptance-v0234/npm-build.log`（新增）
- `docs/acceptance-v0234/npm-ci.log`（新增）
- `docs/acceptance-v0234/npm-test.log`（新增）
- `docs/acceptance-v0234/npm-verify-bonds.log`（新增）
- `docs/acceptance-v0234/npm-verify-levels.log`（新增）
- `docs/acceptance-v0234/npm-verify-manual.log`（新增）
- `docs/acceptance-v0234/npm-verify-protected.log`（新增）
- `docs/acceptance-v0234/production-original30.json`（新增）
- `docs/acceptance-v0234/production-smoke.json`（新增）
- `docs/acceptance-v0234/protected-sha256.json`（新增）
- `docs/acceptance-v0234/rule-json-consistency.json`（新增）
- `docs/acceptance-v0234/server-health.json`（新增）
- `docs/acceptance-v0234/test-integrity.json`（新增）
- `docs/acceptance-v0234/verify-browser-bonds.log`（新增）
- `editor/src/App.vue`（修改）
- `editor/src/QueueEditor.vue`（修改）
- `editor/src/RuleEditor.vue`（修改）
- `editor/src/queue-edit.d.mts`（修改）
- `editor/src/queue-edit.mjs`（修改）
- `editor/src/rule-form.d.mts`（新增）
- `editor/src/rule-form.mjs`（新增）
- `editor/src/style.css`（修改）
- `examples/v0234-C/browser/README.md`（新增）
- `examples/v0234-C/browser/exported.draft.json`（新增）
- `examples/v0234-C/browser/exported.level.json`（新增）
- `examples/v0234-C/browser/interrupted-first-four.json`（新增）
- `examples/v0234-C/browser/one-free-slot.json`（新增）
- `examples/v0234-C/browser/playthrough.json`（新增）
- `examples/v0234-C/browser/refresh.json`（新增）
- `examples/v0234-C/browser/roundtrip.json`（新增）
- `examples/v0234-C/browser/solver.json`（新增）
- `examples/v0234-C/browser/win-ax.txt`（新增）
- `scripts/verify-browser-bonds.mjs`（新增）
- `tests/bond-acceptance.test.mjs`（新增）

## 生成的交付文件

- dist/：本次成功构建的全部产物，含原30关资源。
- git-history/：提交日志、输入基线说明、完整bundle、修复diff、恢复说明。
- MANIFEST.sha256：对最终ZIP所有其他文件计算SHA-256，替换预览版旧清单；作为生成物不进入源码提交。

旧预览README完整保留于docs/README-v0234-preview-history.md。所有本次图片均为实际浏览器截图，未编辑画面内容。
