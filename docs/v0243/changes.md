# 版本与修改文件

V0.24.2 基线提交为 `00690c208942eb05b15b3b261467750ac349439b`。在同一仓库创建 `release/v0243` 工作树。实现提交为 `e4ddd172bdf0a0f3fd3ed9d854c800e5c06e1985`，其后的提交纳入可复测的浏览器记录、构建结果、文档及独立玩家包。打包工具从最终提交生成 `git-history/commits.txt`、`git-history/changes.txt` 和可恢复的 Git bundle。

| 范围 | 修改 |
| --- | --- |
| 游戏视图 | `game/board-view.mjs` 复用棋盘格，`game/game.js` 按球身份更新队列、回收飞行粒子并处理冷启动首触。`game/campaign.mjs` 按进度变化更新图鉴和关卡选择。`game/polish.css` 调整短屏首页、棋盘与弹窗。 |
| 生命周期及内测 | `game/lifecycle.mjs`、`game/economy-ui.mjs` 管理可见性和定时器，`game/experience.mjs`、`packages/playtest/summary.mjs` 提供独立测试摘要。 |
| 存档 | `packages/economy/model.mjs` 释放已结算会话的撤销历史。`packages/economy/store.mjs`、`packages/player-save/model.mjs`、`packages/player-save/browser.mjs` 校验事务来源、通关与收藏，保留可用恢复点。 |
| 发行 | `scripts/v0243/player-content.mjs`、`game/content-reader.mjs`、`vite.player.config.ts`、`infra/player/Dockerfile` 支持只含图鉴原图与剪影的玩家清单。`package.json` 与锁文件记录当前版本。 |
| 复测与交付 | `scripts/v0243/`、`tests/v0243-polish.test.mjs`、旧版移动浏览器和资源核验脚本、`docs/v0243/` 及根 README。原有测试断言全部保留。 |

逐文件详情见 ZIP 内的 `git-history/changes.txt`。解压后可用 `git clone git-history/project.bundle restored` 恢复含基线的提交历史。
