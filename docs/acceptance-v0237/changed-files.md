# V0.23.7 修改文件清单

比较基线：`cffc42df3d9311a97743352205c5ebbc805d4c42`（V0.23.6 正式交付）。本清单覆盖前置复测、增量实现、最终验证和实际浏览器证据，含被gitignore忽略但随交付保留的日志。Git最终提交及压缩包元数据由交付记录另列。

## 主要代码变更

| 范围 | 文件 | 作用 |
| --- | --- | --- |
| 运营纯逻辑 | `packages/economy/config.mjs`、`model.mjs`、类型声明 | 集中参数、体力、库存、签到、图鉴奖励、广告/挑战流水和校验 |
| 运营持久化 | `packages/economy/store.mjs`、`store.d.mts`、`packages/operations/store.mjs` | 数据库版本2、独立配置/运营仓库、只读配置、原子结算和迁移 |
| 广告接口 | `packages/economy/ad-service.mjs` | 适配器生命周期、取消、完整观看与幂等奖励 |
| 救援共享扩展 | `packages/runtime-rescue/index.mjs`、`index.d.mts` | 两区域、确定性救援、绑定保护及原规则复用 |
| 游戏界面 | `game/game.js`、`campaign.mjs`、`economy-ui.mjs`、`economy.css`、`session-commands.mjs` | 玩家入口、道具/奖励/广告界面、会话串行命令、救援并行动画 |
| 配置编辑器 | `editor/src/EconomyConfig.vue`、`App.vue`、`OperationsWorkspace.vue` | 运营配置工作区、表单校验、配置导入导出和版本显示 |
| Worker诊断 | `editor/src/worker-error.mjs`及声明、`editor-jobs.mjs`、`analysis-session.mjs`及声明、`AnalysisWorkspace.vue` | 构造、发送、反序列化及空错误消息处理，保留原求解/分析规则 |
| 证据复核 | `scripts/verify-browser-economy.mjs` | 校验已留档浏览器证据、状态与日志，不重新驱动浏览器 |
| 工程版本 | `package.json`、`package-lock.json`、`index.html`、`editor/index.html` | 统一V0.23.7版本与入口显示 |
| 新增测试 | `tests/economy*.test.mjs`、`tests/rescue*.test.mjs`、`tests/client-session.test.mjs`、`tests/game-session-start.test.mjs`、`tests/worker-errors.test.mjs` | 新增104项，涵盖运营、持久化、广告、救援、客户端异步与Worker边界 |
| 临时夹具 | `examples/v0237-acceptance/` | 浏览器/自动化验收关卡与发布包，不自动发布 |

## 保护与历史资产

原39个受保护文件SHA-256保持一致，正式协议、历史30关及原五槽求解规则不改。原386项测试保留，24个历史测试/辅助文件哈希不变，最终490/490通过且0跳过。分析界面仅补异步错误可见性，不改变评分和求解规则；历史34份分析报告回归通过。

## 逐文件列表

相对V0.23.6基线共195个修改或新增路径。生成的dist、Git历史bundle和MANIFEST另随交付打包，不列为源代码提交。

```text
README.md
docs/acceptance-v0237/README-v0236-baseline.md
docs/acceptance-v0237/acceptance.json
docs/acceptance-v0237/acceptance.md
docs/acceptance-v0237/ad-interface.md
docs/acceptance-v0237/baseline/01-ci.log
docs/acceptance-v0237/baseline/02-test.log
docs/acceptance-v0237/baseline/03-run-build.log
docs/acceptance-v0237/baseline/04-run-verify-protected.log
docs/acceptance-v0237/baseline/05-run-verify-levels.log
docs/acceptance-v0237/baseline/06-run-verify-manual.log
docs/acceptance-v0237/baseline/07-run-verify-bonds.log
docs/acceptance-v0237/baseline/08-scripts-verify-browser-bonds.mjs.log
docs/acceptance-v0237/baseline/09-run-verify-analysis.log
docs/acceptance-v0237/baseline/10-run-verify-browser-analysis.log
docs/acceptance-v0237/baseline/11-run-verify-browser-operations.log
docs/acceptance-v0237/baseline/commands.json
docs/acceptance-v0237/baseline/protected-sha256.json
docs/acceptance-v0237/baseline/rescue-interface-probe.json
docs/acceptance-v0237/baseline/v0236-browser-record-reverification.json
docs/acceptance-v0237/browser-record.md
docs/acceptance-v0237/browser-verification.json
docs/acceptance-v0237/browser/01-empty-editor.jpg
docs/acceptance-v0237/browser/02-test-release.jpg
docs/acceptance-v0237/browser/03-initial-energy.jpg
docs/acceptance-v0237/browser/04-initial-inventory.jpg
docs/acceptance-v0237/browser/05-sign-in.jpg
docs/acceptance-v0237/browser/06-protected-win.jpg
docs/acceptance-v0237/browser/06-protected-win.json
docs/acceptance-v0237/browser/07-tool-undo.jpg
docs/acceptance-v0237/browser/07-tool-undo.json
docs/acceptance-v0237/browser/08-tools-used.json
docs/acceptance-v0237/browser/09-tool-win.jpg
docs/acceptance-v0237/browser/09-tool-win.json
docs/acceptance-v0237/browser/10-milestone-claimed.jpg
docs/acceptance-v0237/browser/11-rescue-pending.jpg
docs/acceptance-v0237/browser/11-rescue-pending.json
docs/acceptance-v0237/browser/12-revived-two-slots.jpg
docs/acceptance-v0237/browser/12-revived-two-slots.json
docs/acceptance-v0237/browser/13-rescue-refreshed.json
docs/acceptance-v0237/browser/14-mixed-rescue-progress.jpg
docs/acceptance-v0237/browser/14-mixed-rescue-progress.json
docs/acceptance-v0237/browser/15-rescue-win.jpg
docs/acceptance-v0237/browser/15-rescue-win.json
docs/acceptance-v0237/browser/16-ad-closed.json
docs/acceptance-v0237/browser/17-ad-load-failure.json
docs/acceptance-v0237/browser/18-ad-play-failure.json
docs/acceptance-v0237/browser/19-ad-completed.json
docs/acceptance-v0237/browser/19-test-ad.jpg
docs/acceptance-v0237/browser/20-stock-refreshed.jpg
docs/acceptance-v0237/browser/21-signin-once.jpg
docs/acceptance-v0237/browser/22-test-config.jpg
docs/acceptance-v0237/browser/23-mobile-inventory.jpg
docs/acceptance-v0237/browser/24-mobile-rescue-offer.jpg
docs/acceptance-v0237/browser/25-revive-ad-cancelled.json
docs/acceptance-v0237/browser/26-free-replay-failed.json
docs/acceptance-v0237/browser/27-chargeable-pending.json
docs/acceptance-v0237/browser/28-chargeable-failure.json
docs/acceptance-v0237/browser/28-zero-energy.jpg
docs/acceptance-v0237/browser/29-zero-energy-block.jpg
docs/acceptance-v0237/browser/30-zero-free-replay.json
docs/acceptance-v0237/browser/31-offline-before.jpg
docs/acceptance-v0237/browser/32-offline-recovered.jpg
docs/acceptance-v0237/browser/33-active-exit.json
docs/acceptance-v0237/browser/34-zero-disabled-entry.json
docs/acceptance-v0237/browser/35-disabled-energy-win.json
docs/acceptance-v0237/browser/36-energy-ad-plus-two.jpg
docs/acceptance-v0237/browser/37-base-five-slot-win.json
docs/acceptance-v0237/browser/38-bound-pair-rescued.jpg
docs/acceptance-v0237/browser/38-bound-pair-rescued.json
docs/acceptance-v0237/browser/39-mobile-bound-rescue.jpg
docs/acceptance-v0237/browser/40-bound-rescue-win.json
docs/acceptance-v0237/browser/40-mobile-bound-win.jpg
docs/acceptance-v0237/browser/41-repeat-rescue-before.json
docs/acceptance-v0237/browser/42-revived-final-failure.jpg
docs/acceptance-v0237/browser/42-revived-final-failure.json
docs/acceptance-v0237/browser/43-final-failure-refreshed.jpg
docs/acceptance-v0237/browser/44-analysis-regression.jpg
docs/acceptance-v0237/browser/44-browser-analysis-report.json
docs/acceptance-v0237/browser/45-analysis-replay-win.jpg
docs/acceptance-v0237/browser/46-official-before-preview.json
docs/acceptance-v0237/browser/47-preview-win.jpg
docs/acceptance-v0237/browser/47-preview-win.json
docs/acceptance-v0237/browser/48-official-after-preview.json
docs/acceptance-v0237/browser/49-cross-tab-rejected.jpg
docs/acceptance-v0237/browser/49-cross-tab-rejected.json
docs/acceptance-v0237/browser/50-cross-tab-restored.json
docs/acceptance-v0237/browser/51-cross-tab-win.json
docs/acceptance-v0237/browser/52-archived-test-release.json
docs/acceptance-v0237/browser/52-restored-empty-catalog.jpg
docs/acceptance-v0237/browser/53-operations-config.jpg
docs/acceptance-v0237/browser/53-restored-default-config.json
docs/acceptance-v0237/browser/54-mobile-layout.jpg
docs/acceptance-v0237/browser/54-mobile-layout.json
docs/acceptance-v0237/changed-files.md
docs/acceptance-v0237/core-changes.md
docs/acceptance-v0237/development/01-tests.log
docs/acceptance-v0237/development/02-tests.log
docs/acceptance-v0237/development/03-build.log
docs/acceptance-v0237/final/01-ci-windows-file-lock.log
docs/acceptance-v0237/final/01-ci.log
docs/acceptance-v0237/final/02-test.log
docs/acceptance-v0237/final/03-run-verify-protected.log
docs/acceptance-v0237/final/04-run-verify-levels.log
docs/acceptance-v0237/final/05-run-verify-manual.log
docs/acceptance-v0237/final/06-run-verify-bonds.log
docs/acceptance-v0237/final/07-run-verify-analysis.log
docs/acceptance-v0237/final/08-test-after-ui-cas.log
docs/acceptance-v0237/final/10-build.log
docs/acceptance-v0237/final/11-test-final.command.json
docs/acceptance-v0237/final/11-test-final.log
docs/acceptance-v0237/final/12-protected-final.command.json
docs/acceptance-v0237/final/12-protected-final.log
docs/acceptance-v0237/final/13-historical-browser-analysis.command.json
docs/acceptance-v0237/final/13-historical-browser-analysis.log
docs/acceptance-v0237/final/14-historical-browser-bonds.command.json
docs/acceptance-v0237/final/14-historical-browser-bonds.log
docs/acceptance-v0237/final/15-historical-browser-operations.command.json
docs/acceptance-v0237/final/15-historical-browser-operations.log
docs/acceptance-v0237/final/16-build-final.log
docs/acceptance-v0237/final/17-test-release.log
docs/acceptance-v0237/final/18-browser-evidence.log
docs/acceptance-v0237/final/19-protected-release.log
docs/acceptance-v0237/final/commands.json
docs/acceptance-v0237/final/extended-fixture-validation.json
docs/acceptance-v0237/final/historical-asset-preservation.json
docs/acceptance-v0237/final/historical-browser-operations-verification.json
docs/acceptance-v0237/final/historical-tests-sha256.json
docs/acceptance-v0237/final/installation-attempts.json
docs/acceptance-v0237/final/protected-sha256.json
docs/acceptance-v0237/final/verification-summary.json
docs/acceptance-v0237/git-record.md
docs/acceptance-v0237/known-issues.md
docs/acceptance-v0237/operations-config.md
docs/acceptance-v0237/player-save.md
docs/acceptance-v0237/preflight.md
docs/acceptance-v0237/rescue-proposal.md
editor/index.html
editor/src/AnalysisWorkspace.vue
editor/src/App.vue
editor/src/EconomyConfig.vue
editor/src/OperationsWorkspace.vue
editor/src/analysis-session.d.mts
editor/src/analysis-session.mjs
editor/src/editor-jobs.mjs
editor/src/worker-error.d.mts
editor/src/worker-error.mjs
examples/v0237-acceptance/extended/README.md
examples/v0237-acceptance/extended/binding-rescue.draft.json
examples/v0237-acceptance/extended/binding-rescue.level.json
examples/v0237-acceptance/extended/binding-rescue.proof.json
examples/v0237-acceptance/extended/generate-fixtures.mjs
examples/v0237-acceptance/extended/loss-a.level.json
examples/v0237-acceptance/extended/loss-b.level.json
examples/v0237-acceptance/extended/temporary-extended-release.json
examples/v0237-acceptance/level-1.json
examples/v0237-acceptance/level-2.json
examples/v0237-acceptance/level-3.json
examples/v0237-acceptance/level-4.json
examples/v0237-acceptance/level-5.json
examples/v0237-acceptance/level-6.json
examples/v0237-acceptance/repeat-failure/README.md
examples/v0237-acceptance/repeat-failure/draft.json
examples/v0237-acceptance/repeat-failure/generate-fixture.mjs
examples/v0237-acceptance/repeat-failure/level.json
examples/v0237-acceptance/repeat-failure/proof.json
examples/v0237-acceptance/repeat-failure/temporary-release.json
examples/v0237-acceptance/temporary-test-release.json
game/campaign.mjs
game/economy-ui.mjs
game/economy.css
game/game.js
game/session-commands.mjs
index.html
package-lock.json
package.json
packages/economy/ad-service.mjs
packages/economy/config.d.mts
packages/economy/config.mjs
packages/economy/model.mjs
packages/economy/store.d.mts
packages/economy/store.mjs
packages/operations/store.mjs
packages/runtime-rescue/index.d.mts
packages/runtime-rescue/index.mjs
scripts/package-v0237.py
scripts/verify-browser-economy.mjs
tests/client-session.test.mjs
tests/economy-audit.test.mjs
tests/economy-ui-integration.test.mjs
tests/economy.test.mjs
tests/game-session-start.test.mjs
tests/rescue-boundaries.test.mjs
tests/rescue-runtime.test.mjs
tests/worker-errors.test.mjs
```
