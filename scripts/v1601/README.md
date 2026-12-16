# 口袋动物捕捉 V1.2.0 RC2 本地复核

本地分支为 release/v1.2.0-rc2，基线为 b732cddee95c8c310ee6bd39f9bd6c2df0c24303。对外版本 1.2.0。只导入 wechat-release。为保护清单，建议将完整目录复制到新的空目录后执行微信普通编译。

## 从源码复现

在独立解压的 source 根目录使用 Windows、Node 24.22.0 和 npm 11.19.1。仅全新安装时运行 npm.cmd ci。已有共享依赖链接的工作树请复用现有依赖。不要将另一工程覆盖到输出目录。以下命令均在本地执行。

```powershell
npm.cmd run build:wechat:rc
$rc=(Resolve-Path 'wechat-minigame/dist-wechat-rc').Path
$env:STAGE6_RC_DIR=$rc
$env:STAGE6_HOME_REPORT="$PWD/var/rc2/home-840.json"
New-Item -ItemType Directory -Path "$PWD/var/rc2" -Force
node --test scripts/v1601/home-test.mjs tests/wechat-stage54-ad.test.mjs scripts/v1600/gate-test.mjs scripts/v1600/rank-test.mjs
$env:STAGE6_RC_DIR=$null
$env:STAGE6_HOME_REPORT=$null
```

校验只允许既定的 480 个文件。主域必须包含原生接口，开放域、首屏狐狸、配置和候选摘要必须匹配。历史设计对照程序仍可读旧模块与素材，RC2 主域不引入旧角色渲染器及骨骼数据。脚本使用本地模拟的微信环境，不向微信提交成绩或广告请求。

## 基线与视觉对照

以下命令以原机已有的 RC1、Stage5.4 隔离对照工程为输入。使用已安装的 Chrome 运行离线 Canvas 测试。生成截图时读取两个候选的实际 game.js，独立生成报告。正式生产账号不参与。

```powershell
$d='D:/AnimalCatcher'
$rc1="$d/v120-stage6-rc1/wechat-release"
$lab="$d/v120-stage5.4-review/wechat-offline-review"
node scripts/v1540/verify.mjs "$rc" "$lab" var/rc2 --wechat-rc
node scripts/v1601/visuals.mjs rc1 "$rc1" var/rc2/images
node scripts/v1601/visuals.mjs rc2 "$rc" var/rc2/images --sweep
$env:STAGE54_TRIAL_DIR=$rc
$env:STAGE54_OFFLINE_DIR=$lab
$env:WECHAT_STAGE54_AD_BUNDLE="$rc/game.js"
node --test tests/wechat-stage54-ad.test.mjs tests/wechat-stage54-ranking.test.mjs
$env:STAGE54_TRIAL_DIR=$null
$env:STAGE54_OFFLINE_DIR=$null
$env:WECHAT_STAGE54_AD_BUNDLE=$null
python scripts/v1601/check-release.py "$d/pocket-animal-catcher-v1.2.0-stage6-rc1.zip" "$d/v120-stage6-rc2"
```

最后一项复核完整交付目录下的 reports 和 wechat-release。可附加普通编译的工程副本路径进行逐文件复验。冻结数据及美术历史校验脚本 scripts/v1600/protect.py 仅在 RC1 工作树对 RC1 执行。RC2 的 check-release.py 将封存 RC1 与 RC2 逐文件比较，包括两个版本的 210 关重放结果、原画边界和截图摘要。

## 旧回归输入

此前 125 关的历史测试仍需要工作树中的默认 dist。只在独立源码副本中运行以下命令。它们不会覆盖 dist-wechat-rc，默认 dist 不得交付为候选工程。

```powershell
npm.cmd run build:wechat
npm.cmd test
npm.cmd run test:wechat
.\node_modules\.bin\tsc.cmd --noEmit -p wechat-minigame/tsconfig.json
```
