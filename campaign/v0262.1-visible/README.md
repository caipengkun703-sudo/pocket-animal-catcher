# V0.26.2.1 正式关卡来源

001–003 使用 `campaign/v0251/stage1/levels/` 中已经确认的降难度版本。004–100 使用本目录的 `entries/NNN.json`，包含固定关卡 ID、动物 ID、原始指纹、新内容、新指纹及五槽无道具证明。对应基线来自 `public/expert100-v2/release.json`，第 004–010 关的阶段一候选仍保存在原研发目录。

研究首页使用 `/game/?campaign=visible-bonds`，完整本地发布包位于 `public/visible-bonds/release.json`。正式网页构建和微信构建读取同一批关卡，只写入游戏需要的关卡数据。玩家已有通关和动物收藏继续通过稳定 ID 识别。

## 重跑数据验证

在工程根目录运行以下命令。最后一条会刷新逐关报告与本地发布包。

```text
node scripts/visible-bonds/migrate.mjs
node scripts/visible-bonds/difficulty.mjs
node scripts/visible-bonds/verify-release.mjs
node --test tests/visible-bond-campaign.test.mjs
```

第一条默认复核已有结果。使用 `--start 5 --end 5 --force` 可以从冻结基线重算第 005 关；随后对同一关运行第二条，重新写入评分摘要。每次重新生成发布包前都需完成第三条。研究不同合法摆放时可运行 `node scripts/visible-bonds/alternatives.mjs 7 9`，候选试算文件独立保存在 `reports/v0262.1/visibility/alternatives/`。

## 排列与实测

优先在原列内调整绑定端点，保持其他球相对顺序。需要换列时，仅迁移绑定端点。按原共享引擎拒绝非法配置，并重新验证当前关卡证明。逐关档案列出旧、新队列与证明，包含从开局独立搜索得到的另一份求解结果、静态激活、动态激活和提前选球导致的预设取消记录。

[逐关难度与策略胜率](../../docs/v0262.1/visibility/关卡及难度复核.md) · [可复查的百关 JSON](../../docs/v0262.1/visibility/levels-and-difficulty.json)
