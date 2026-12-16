> 此页记录 b732cdd 的 RC1 历史步骤。当前 RC2 请使用 scripts/v1601/README.md，勿对 RC2 使用旧版保护脚本。

# 口袋动物捕捉 V1.2.0-RC1 本地构建

对外版本 1.2.0。候选开发分支 **release/v1.2.0-rc1**，来源为 Stage5.4 的 ae13746ab8cc3a794f51875460edc6ae31f60230。已交付的 wechat-release 可独立使用，建议复制整个目录再导入微信开发者工具，防止工具重写交付清单中的项目设置。

## 从源码重建

环境为 Windows、Node 24.22.0、npm 11.19.1。下列命令从全新的 source 根目录执行。工作树已经接好相同依赖时跳过 npm ci。不要在共享依赖的链接上重装。

```powershell
npm.cmd ci
npm.cmd run build:wechat:rc
```

仅取 **wechat-minigame/dist-wechat-rc** 全目录。保留空的独立输出路径，勿将旧工程或私有配置复制进去。命令不调用微信工具、不上传。每个编译目标都会读取保护的旧内容做校验。RC 使用 Stage5.4 的完整压缩目录、210 关选择逻辑、原生广告服务和开放数据域。体力广告保留完播加 1。正式排行策略从 ranking-release.json 的 networkProfile 及 friendRankingEnabled 读取，不依赖体验权限。开发工具始终使用开发存档。不得为了试正式分支而强制更改客户端环境。

| 命令 | 输出目录 | 适用范围 |
|---|---|---|
| build:wechat:rc | dist-wechat-rc | 本次唯一候选目标 |
| build:wechat:trial | dist-wechat-trial | 复验 Stage5.4 |
| build:r2 | dist-r2-review | 老离线测试 |
| build:wechat | dist | 历史 125 关回归输入，禁止作本次候选 |

构建拒绝混用旧版、测试参数及无关文件。运行摘要是将除 project.config.json 外的相对路径按字典序排列，构成 [路径, SHA-256] 的数组，再对紧凑 JSON 的 UTF-8 字节做 SHA-256。未改动的运行文件要求完全一致，开发者工具自动写回的设置不进入归档。若工具链或内容引起差异应先逐文件核对，切勿为使检查通过而更新摘要。

## 本地回归

```powershell
npm.cmd run build:wechat
npm.cmd run build:wechat:trial
npm.cmd run build:r2
npm.cmd run build:wechat:rc
npm.cmd test
npm.cmd run test:wechat
$env:STAGE6_RC_DIR=(Resolve-Path wechat-minigame/dist-wechat-rc).Path
node --test tests/wechat-stage54-ad.test.mjs scripts/v1600/gate-test.mjs scripts/v1600/rank-test.mjs
$env:STAGE6_RC_DIR=$null
$env:STAGE54_TRIAL_DIR=(Resolve-Path wechat-minigame/dist-wechat-rc).Path
$env:STAGE54_OFFLINE_DIR=(Resolve-Path wechat-minigame/dist-r2-review).Path
$env:WECHAT_STAGE54_AD_BUNDLE="$env:STAGE54_TRIAL_DIR/game.js"
node --test tests/wechat-stage54-ad.test.mjs tests/wechat-stage54-ranking.test.mjs
node scripts/v1540/verify.mjs $env:STAGE54_TRIAL_DIR $env:STAGE54_OFFLINE_DIR var/verify-rc --wechat-rc
$env:STAGE54_TRIAL_DIR=$null
$env:STAGE54_OFFLINE_DIR=$null
$env:WECHAT_STAGE54_AD_BUNDLE=$null
```

原机也可将上述两个目录分别指定为交付的 wechat-release 和 Stage5.4 的 wechat-offline-review，本轮交付包对照采用此方式。所有测试均隔离平台回调。gate-test 只在内存中做反例。rank-test 通过游戏触控驱动真实编译出来的主域和开放域，无网络桥接。verify.mjs 保留了 Stage5.4 的默认断言，仅在第四个参数是 --wechat-rc 时切换候选校验。

## 原机冻结保护

从 Git 工作树执行下列命令。需要原机上的历史分支和压缩包、两套冻结基线、Stage5.3-R2 美术索引，以及 Stage5.4 的交付目录。独立解压的源码不含本机 Git 历史，可直接使用归档内的保护结果。Python 3.11 以上。

```powershell
python scripts/v1600/protect.py wechat-minigame/dist-wechat-rc protection.json --archive D:/AnimalCatcher
```

该脚本只读取基线。它在内存中严格核对主域唯一允许改变的排行发布常量，不修改产物。既有极端并发覆盖问题仍保留，验证反例重现不能当作问题已解决。
