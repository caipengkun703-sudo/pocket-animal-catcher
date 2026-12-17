# V1.2.1 首次试玩与首关

在源码根目录执行。基线为 Stage7 RC2 的 ad2cb0b4f212422e96f22ef5bea0ae27a1e5e902。运行目录只使用 wechat-minigame/dist-wechat-rc。微信开发者工具可直接导入交付包内的 wechat-release。

## 生成本地候选

```powershell
npm.cmd ci
npm.cmd run build:wechat:rc
$env:STAGE6_RC_DIR=(Resolve-Path wechat-minigame/dist-wechat-rc).Path
node --test tests/wechat-stage54-ad.test.mjs scripts/v1600/rank-test.mjs scripts/v1600/gate-test.mjs scripts/v1601/home-test.mjs
node node_modules/typescript/bin/tsc -p wechat-minigame/tsconfig.json
```

建议使用 Node 24.22.0 和随附锁文件，在干净的源码副本复现。使用交付工程做普通编译无需安装依赖。不要在开发者工具自动补齐配置后的目录重新生成封存包。

## 数据与存档

- campaign/v121-chick 是附件 select.mjs 的 A0、B1 唯一选款。原始 PNG 与附件证明只供校验，运行包沿用现有棋盘渲染。
- 试玩复用 Tutorial-00 身份、规则和独立存储。正式内容先按 v120-stage51 完整验收基线装载，再由 content.mjs 仅替换第 1 关。旧冻结目录继续完整保留。
- 新首关版本为 4，旧局验签依赖原挑战版本和摘要。存档键不变。新关卡的原生关卡摘要、路径和难度校准在本目录的脚本与交付报告中核对。

## 重新执行独立验证

```powershell
$env:RC120_SOURCE="D:/AnimalCatcher/v120-stage6-rc2/source"
node scripts/v1211/solve.mjs ../recheck/solve
node scripts/v1211/screens.mjs new $env:STAGE6_RC_DIR ../recheck/screens
node scripts/v1211/screens.mjs old D:/AnimalCatcher/v120-stage6-rc2/wechat-release ../recheck/screens $env:RC120_SOURCE
```

浏览器测试需要本地 Chrome。没有 Git 历史时，求解脚本只从 RC120_SOURCE 读取旧试玩 JSON。protect.py 的参数见其文件头，需要原始封存 ZIP、Stage7 清单、选款目录、普通编译副本和交付结构。

## 历史回归

```powershell
npm.cmd run build:wechat
npm.cmd test
npm.cmd run test:wechat
```

历史测试还依赖 dist 中的 125 关兼容构建。该目录不用于本次交付或验收。候选命令始终是 build:wechat:rc。
