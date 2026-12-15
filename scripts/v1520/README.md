# 口袋动物捕捉 V1.2.0 Stage5.2 开发与复验

本目录服务于 210 关图鉴接入的独立分支。微信开发者工具直接导入交付根目录的 `wechat-review`，普通编译。不要将本地验收版本用于上传、预览码或提审。开发者工具可能自动建立个人偏好文件，该文件未收录。

## 本地构建

在解压的 source 下执行。现场环境为 Windows、Node.js 24.22.0 与 npm，建议使用相同 Node 主版本。常规构建使用仓库内已核验的运行副本，无需安装图片编码器或接触美术母版。

```powershell
npm.cmd ci
npm.cmd run build:stage52
node scripts/v1520/audit.mjs wechat-minigame/dist-stage52 ../local52/reports
```

可直接导入生成的 `wechat-minigame/dist-stage52`。需要在浏览器复验时，以下步骤使用一个全新的本地输出目录。运行前请确认其中没有同名工程。

```powershell
Copy-Item -LiteralPath wechat-minigame/dist-stage52 -Destination ../local52/wechat-review -Recurse
node scripts/v1520/web/install.mjs ../local52
node scripts/v1520/web/check.mjs ../local52
```

打开 ../local52/web/index.html。保留同级 wechat-review 目录。网页测试需要本机 Chrome，可用 CHROME 环境变量指定位置。页面加载同一份 game.js，以本地文件模拟微信宿主。图片按分包读取。离线浏览器耗时不可折算成手机耗时。

## 回归

兼容性测试还会读取早先的构建产物。请在独立源码副本中按顺序运行。build:wechat 是原有兼容性构建，编辑器包名仍保留其旧版版本号。Stage5.2 单独使用 build:stage52，沿用 Stage5.1 的模拟进度入口和迁移流程。

```powershell
npm.cmd run build:wechat
npm.cmd run build:stage51
npm.cmd run build:stage52
npm.cmd test
npm.cmd run test:wechat
node --test tests/wechat-stage52-gallery-assets.test.mjs tests/wechat-stage52-view.test.mjs
```

## 索引、资源与权限

- 编译时按 animalId 对照 Stage5.1 冻结项及 campaign/v120-stage52-art/index.json，验证身份、顺序和 SHA-256。新增 85 条介绍及展示边界来自 Stage4.3。五张旧岛沿用现有 RC2 路径。按 categoryOrder 展示每类 30 关，保留关卡全局顺序与历史图鉴编号。
- 运行时沿用主游戏入口、共享引擎、图鉴及存档服务。验收入口的模拟进度完全隔离。review-host.js 仅向游戏提供允许的接口，将持久化限定于 pocket.animals.52.r1:。真实广告、排行榜、分享、登录和生产接口均不可调用。
- 复验运行副本时，可使用 `node scripts/v1520/art/audit.mjs "<美术冻结目录>" "<输出报告目录>" "<sharp 0.34.5 模块目录>"`。如需比对编码复现，使用 `node scripts/v1520/art/rebuild.mjs "<美术冻结目录>" "<sharp 模块目录>" --check`。presentation.mjs 为本轮生成展示元数据的脚本，需两项外部输入，即美术冻结目录和 Stage4.3 的 app 目录。普通构建不运行这些步骤。
- protection.py 用于交付现场独立复核，需要完整 Git 历史、稳定分支、两套已冻结包及旧版验收目录。交付源码本身不包含 .git。存档迁移及排行兼容见 [迁移说明](../v1510/migration.md) 和 [排行说明](../v1510/ranking.md)。
