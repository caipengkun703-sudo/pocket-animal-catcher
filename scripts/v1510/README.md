# 口袋动物捕捉 · V1.2.0 Stage5.1

从工程根目录执行。使用 Node.js 22.12 或以上版本，本次环境为 Node.js 24.22.0。下列目录名均可改为本地空目录。请勿在稳定版工作目录内执行构建。

## 本地验收

```sh
npm ci
npm run build:stage51
node scripts/v1510/web/install.mjs ../local-review
node scripts/v1510/content/audit.mjs wechat-minigame/generated/runtime-stage51.json ../local-review/reports
node --test tests/wechat-stage51-content.test.mjs tests/wechat-stage51-save.test.mjs tests/wechat-stage51-ranking.test.mjs
```

微信开发者工具导入 `../local-review/wechat-local` 或 `wechat-minigame/dist-stage51`。选择小游戏和游客模式，仅本地编译。不绑定正式账号。直接打开 `../local-review/web/index.html` 可试同一份 game.js，需要保留相邻的 wechat-local 目录。Windows 下 Chrome 若安装在其他位置，先把 CHROME 环境变量设为浏览器可执行文件路径。

```sh
node scripts/v1510/web/smoke.mjs ../local-review
node scripts/v1510/web/boundaries.mjs ../local-review
```

验收启动页只在 --stage51 本地构建出现。所有读写都在 pocket.animals.51.local: 下。新玩家、旧档 125、直接点关会新建模拟档，刷新后点继续试玩可继续最近一局。页面只模拟设备宿主，本地游戏从小游戏主入口进入正式 OperationsSession。浏览器不代表微信设备的存储限制、授权、音频或性能。边界脚本使用外部时钟加速并按冻结证明发送触摸，不直接写入通关结果。

## 兼容回归

旧版测试还读取默认 125 关生成文件及已构建音频。新解压的源码目录中请先执行以下步骤。默认构建生成在 dist，210 关本地构建生成在 dist-stage51，两者互相独立。

```sh
npm run build:wechat
npm run build:stage51
npm test
npm run test:wechat
```

禁止使用历史上传脚本进行本次本地验收。默认版保留原有配置和发布逻辑。--stage51 采用已验证的 210 关目录，关闭平台广告和排行联网，未携带正式 AppID。V1.2.0 正式发布构建尚未开放。原画和浮岛批量接入、真实跨账号网络测试均不在本轮范围内。

## 核心文件

- [内容来源和校验](content/README.md) 说明打包、版本及验证逻辑。离线可从本目录所属工程直接重建，不需重新导入原包。
- [旧档保护与恢复](migration.md) 说明稳定 ID、不可写备份、迁移标记和失败保护。
- [排行兼容](ranking.md) 说明最高成绩保护和 Stage5.3 真机待验项。
- protection.py 为本次交付现场的只读复验工具，依赖真实 Git 工作区、既有前置清单、旧发布目录及两套独立冻结包。参数按顺序为交付目录、稳定备份目录、稳定工作目录、关卡冻结目录、美术冻结目录。该脚本只将报告写入交付目录。验收包内使用根目录的 SHA256SUMS.txt 核对文件即可。
