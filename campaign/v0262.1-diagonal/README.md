# V0.26.2.1 正式百关斜对角绑定修订

此目录的 004–100 来自上一次 V0.26.2.1 交付的百关内容。001–003 直接沿用原来已确认的无绑定关卡。网页玩家包、开发首页、微信构建及可选后台初始化均使用 `scripts/diagonal-bonds/release-entries.mjs` 中的 `readDiagonalEntries()`。可选后台初始化仅处理新数据库，已有管理目录继续通过原有发布流程更新。

每个修订条目保留上一份正式内容指纹、原有稳定 ID、新版本和可重放通关证明。在 `campaign/v0262.1-visible` 可取得此前版本。研发发布包位于 `public/diagonal-bonds/release.json`，玩家包仅包含实际运行所需数据。

## 复验正式内容

在工程根目录执行以下命令。

```text
node scripts/diagonal-bonds/verify.mjs
node --test tests/diagonal-bond-campaign.test.mjs
```

第一条命令逐关比较数据，验证旧、新证明，以独立搜索重新从开局求解，检查绑定每次激活时的位置、补位及双球联合移除，核对网页资源清单并导出研发发布包。报告在 `docs/v0262.1/diagonal/关卡及难度复核.md` 及同目录 JSON。坐标均从 0 开始，激活轨迹记录为 [行，列]。每颗球的位置记录另有 row、column 字段。

## 候选修复及难度比较

候选生成只移动预设绑定端点。所有非绑定球均保留原列与相对顺序。遇到求解预算耗尽的候选保留搜索状态，只有经共享规则实际胜利的候选才能写入输出。以下是此次离线生成过程；如需重做，应先在单独工作树执行。

```text
node scripts/diagonal-bonds/migrate.mjs --force
node scripts/diagonal-bonds/difficulty.mjs --force
node scripts/diagonal-bonds/refine.mjs 4 5 6 7 8 9 10 11 13 15 20 30 31 32 33 42 44 57 58 67 68 71 73 74 78 80 82 89 90
node scripts/diagonal-bonds/refine.mjs --wide 9 10 15 31 42 57 74 90
node scripts/diagonal-bonds/refine.mjs --lookahead 9 42
node scripts/diagonal-bonds/difficulty.mjs --force
node scripts/diagonal-bonds/verify.mjs
```

对原队列优先进行最少步数的局部修复，如求解或难度复核需要，再尝试另一端点或把两端一起移至合法位置。候选筛选使用关卡种子 `0x26d1a60 + 673 × 关卡编号`。最终复核使用另一组固定种子 `26201000 + 65537 × 关卡编号`，每种策略每个版本各运行 100 次。部分难度指标可能因绑定时机变化及策略随机性而有差异。逐关报告列出全部实测结果。
