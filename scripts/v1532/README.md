# V1.2.0 Stage5.3-R2 首发榜单

本分支从 4c29e50 分出。微信开发者工具应导入 `wechat-minigame/dist-r2-review`，交付包中的同一目录名为 `wechat-review`。这套本机验收工程不能用来发布或检查真实微信成绩。

## 重建和复核

在工程根目录使用 Node 24、npm 及锁文件安装依赖。以下命令均不上传微信。

```sh
npm ci
npm run build:r2
node scripts/v1532/concurrency.mjs r2-record.json
node --test tests/wechat-r2-boundary.test.mjs tests/wechat-r2-concurrency.test.mjs tests/wechat-stage53-r2-storage.test.mjs
```

报告路径必须尚不存在。全量测试还依赖历史 125 关构建的目录和素材。在这个独立副本中执行 `npm run build:wechat` 生成历史测试输入，再执行 `npm test` 和 `npm run test:wechat`。历史构建不属于 R2 交付玩家包。R1 的断言从 `tests/fixtures/ranking-r1` 读取旧实现，R2 并发脚本显式加载当前 `wechat-minigame/ranking-open-data/index.js`。目录下的历史资源不进入微信运行目录。

## 读写边界

- `offline.mjs` 仅在本机验收构建生效。开放域只用易失内存，主域存档使用 `pocket.animals.lab.r2:`。仅展示本机自己的实际收藏量。
- 正式逻辑区分开发、体验和发布三套键。在线构建需要独立审核开关，目前未授权，构建器会拒绝。不得把本机确认或内存回放用作微信授权证据。
- 每分 7 个位置，208 至 210 分各自独占一个位置。一组完整写入可以承受 6 个不同的迟到低分。七个不同迟到低分仍可能覆盖高分。脚本刻意保留降分反例，测试通过表示边界如实复现。
- 生产上线仍受 P0 限制。详见交付包的 REPORT.md、并发记录和真机计划。
