# 口袋动物捕捉 V1.2.0 Stage5.4 微信联调构建

使用 Node 24 和锁文件。以下命令在源码根目录执行，不需要上传。已交付微信工程可直接导入，开发时才需要重建。

```powershell
npm ci
npm run build:wechat:trial
```

输出到 `wechat-minigame/dist-wechat-trial`。仅此构建开启 Stage5.4 微信原生能力和完播体力加 1。开发者工具导入交付目录中的 `wechat-trial`，无需将整个源码目录导入。不要把模拟广告、本机验收、探针或自动预览参数混入此命令。保留开发、体验和正式三套独立存档与成绩字段。进入实际环境后，观看广告及参与排行可能请求微信服务，使用已获授权的账号。

`npm run build:r2` 保留隔离模式，生成 `wechat-minigame/dist-r2-review`。为复查旧版本，交付中 wechat-offline-review 直接取自 8501ffd 对应验收包。本轮编译器排除了未启用的历史选关器，重新构建离线模式的入口字节可能与原存档包不同。

## 离线验证

使用交付的两份目录作为测试输入。在准备完依赖后，按顺序构建早期测试所需目录以及当前目录。历史默认构建仅供旧回归，不用于本次联调。不运行任何 preview 或 upload 命令。

```powershell
npm run build:wechat
npm run build:wechat:trial
npm test
npm run test:wechat
node scripts/v1540/verify.mjs ../wechat-trial ../wechat-offline-review var/verify54
$env:STAGE54_TRIAL_DIR = (Resolve-Path ../wechat-trial).Path
$env:STAGE54_OFFLINE_DIR = (Resolve-Path ../wechat-offline-review).Path
$env:WECHAT_STAGE54_AD_BUNDLE = (Resolve-Path ../wechat-trial/game.js).Path
node --test tests/wechat-stage54-ad.test.mjs tests/wechat-stage54-ranking.test.mjs
$env:STAGE54_TRIAL_DIR = $null
$env:STAGE54_OFFLINE_DIR = $null
$env:WECHAT_STAGE54_AD_BUNDLE = $null
```

提取源码时保留所需的关卡、图片、声音及历史测试文件。自动化脚本将微信服务隔离在本地，不使用任何真实账号。verify.mjs 重新核对运行数据、图片路径、构建隔离开关，使用实际引擎逐关重放五槽证明并输出 JSON。
