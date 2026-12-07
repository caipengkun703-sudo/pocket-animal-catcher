# 口袋动物捕捉 V1.0.0

本次正式生产包以已验收的 RC 为基线。微信开发者工具导入交付包内的 `wechat-minigame/dist`。

[正式构建、最终回归与上线说明](docs/v100-release/README.md)

## 已验收的 V1.0.0 RC
微信小游戏含 125 关、五类动物图鉴和独立试玩关。零库存道具支持点击“看视频”获取并直接使用。

[候选版运行说明、真机预览与验收报告](docs/v100-rc/README.md)

# 口袋动物捕捉 V0.30.1

微信小游戏商业化构建支持六种激励视频场景。可直接将 `wechat-minigame/dist` 导入微信开发者工具。

[本版交付与真机预览](docs/v0301/README.md) · [广告配置及奖励](docs/v0301/广告配置及奖励.md) · [测试报告](docs/v0301/qa/README.md)

## V0.30.0 动物园章节

正式游戏含 125 关与五类动物图鉴。微信开发者工具导入交付包内的 `wechat-minigame/dist`；从工程根目录运行 `npm ci` 和 `npm run build:wechat` 可重新构建。

[本版试玩码、运行说明和验收结果](docs/v0300-stage2/README.md) · [25 关难度对比](docs/v0300-stage2/difficulty/README.md) · [新增动物美术总览](docs/v0300-stage2/art/20-animals.png)

## 第一阶段历史试玩包

[五关困难梯度试玩、微信预览码与验收报告](docs/v0300-stage1/difficulty-v2/README.md)

[手测试玩码、五种动物画布对照、导入目录和完整验收记录](docs/v0300-stage1/README.md)

## V0.28.1

[首次捕捉试玩、难度证明、录屏与音效实测交付记录](docs/v0281/release/README.md)

## V0.28.0 体验版

本次微信体验构建、玩家说明、100 关重放及平台待验项见[体验版交付记录](docs/v0280/release/README.md)。

## V0.26.3.1 历史交付

[最终失败体力结算修复、同条件复现与 iOS 真机待验说明](docs/v0263.1/ios-energy/README.md)

本次交付包含 10 分钟体力恢复与满槽点击修复。[最新验收与真机预览说明](docs/v0263.1/capacity/README.md)

首页的三个入口已移至动物展示框外，最终失败仅显示“重新挑战”和“返回首页”。[本次补充验收与两端截图](docs/v0263.1/supplement/README.md)

本机微信开发者工具导入 `D:/AnimalCatcher/v0263.1-ui/wechat-minigame/dist`。解压交付 ZIP 后选择 `wechat-dist/`。已同步更新的网页版在 `player-web/`，可以静态托管。两端均沿用已有玩家存档。

[20 项验收与运行说明](docs/v0263.1/README.md) · [首页与挑战对比截图](docs/v0263.1/ui/README.md)

# 动物捕捉器 V0.26.3 · 微信小游戏性能与资源优化

微信开发者工具可直接导入 `D:/AnimalCatcher/v0263/wechat-minigame/dist`。在其他电脑上请选择交付 ZIP 中的 `wechat-dist/`。正式包使用本地存档，测试广告和故障复验使用隔离的 `wechat-dist-test/`。两份预览码分别位于 ZIP 的 `preview/` 和 `preview-test/`。

[运行说明、性能证据和 30 项验收](docs/v0263/README.md)

# 动物捕捉器 V0.26.2.1 · 斜对角绑定与退出确认

本机微信开发者工具可直接导入 `D:/AnimalCatcher/v0262.1-diagonal/wechat-minigame/dist`。从本版 ZIP 解压后，选择 `wechat-dist`。带模拟广告的隔离测试包位于 `wechat-dist-test`。在工程根目录运行 `npm ci`、`npm run build:wechat` 可重建正式包。

新挑战中，静态与动态绑定首次生效均要求两颗球分别位于第一、第二行及相邻两列。预设可以等到补位后激活。先取一端会取消尚未生效的预设。已生效的斜线可随补位变为横线，并继续按原伙伴联合选取。进行中的旧挑战按保存的关卡版本恢复。

退出确认弹窗按整个屏幕居中；“继续挑战”和“退出挑战”使用相同尺寸。关卡调整记录、逐关证据、截图及本版实体手机验收状态见[合并验收报告](docs/v0262.1/diagonal/README.md)。[前一版三格可视绑定报告](docs/v0262.1/visibility/README.md)保留供历史对照。

## 动物捕捉器 · 微信小游戏 V0.26.2

微信开发者工具导入 `D:\AnimalCatcher\v0262\wechat-minigame\dist` 即可试玩。测试广告和失败复活使用同级 `dist-test`，该包使用独立存档。100 种卡通动物、体力、道具、七日签到及分类图鉴奖励已接入。

[微信导入说明](wechat-minigame/README.md) · [40 项验收](docs/v0262/README.md) · [运营界面对比与实际录像](docs/v0262/comparison/README.md) · [存档迁移说明](docs/v0262/微信本地存档与运营验证.md)

## 微信小游戏 V0.26.1.1 历史交付

微信开发者工具选择「小游戏 → 导入」，打开 `D:\AnimalCatcher\v0261.1\wechat-minigame\dist`。首次进入显示正式首页。点「开始捕捉」进入正常关卡，旧存档可继续挑战。手机扫码后请重点体验首触播放原曲、连续选球时色块入球，以及微信切后台后的声音恢复。[导入与手机试玩](wechat-minigame/README.md)

[网页与微信八组画面对照](docs/v0261.1/comparison/README.md) · [吸附录屏](docs/v0261.1/motion/README.md) · [六种屏幕模拟及编辑器检查](docs/v0261.1/screen-checks/README.md) · [本版验收记录](docs/v0261.1/README.md)

## 微信小游戏 V0.26.1 · 百关版历史

微信小游戏已接入 100 个正式关卡。Windows 上从微信开发者工具导入 `D:\AnimalCatcher\v0261\wechat-minigame\dist`，点击「编译」。[构建、手机扫码及试玩说明](wechat-minigame/README.md)

001—003 沿用 V0.26.0 已试玩队列，004—100 采用已发布百关目录。100 关五槽无道具证明已逐步对照网页共享引擎。七个指定关卡已在 Windows 浏览器触控模拟中通关，策划随后在手机上试玩此百关版并反馈了本次修复的体验问题。[关卡来源与百关结果](docs/v0261/content.md) · [七关试玩与截图](docs/v0261/browser/README.md) · [教学操作记录](docs/v0261/tutorial/README.md) · [微信官方预览包体核对](docs/v0261/preview-sizes.json)

## 微信小游戏 V0.26.0 · 前三关技术验证

首阶段的原生 Canvas 移植及验证记录保存在[V0.26.0 移植报告](docs/v0260/README.md)。

## 动物卡通图鉴

美术浏览、分类总览和实测记录见[百种动物图鉴](assets/cartoon-gallery/gallery.html)、[图鉴总览图](assets/cartoon-gallery/sheets/all.png)及[交付说明](docs/cartoon-gallery-full/README.md)。在工程根目录运行 `npm ci` 和 `npm run build:player`，可将带完整卡通图鉴的正式玩家端构建至 `player-dist/`。使用 `npm run build:gallery` 可单独构建配合前十关队列优化的试玩版。

## 动物捕捉器 V0.25.1 · 前十关难度试玩

使用 `npm ci` 和 `npm run build:stage1` 生成阶段一静态玩家包，然后运行 `node scripts/v0242/serve-player.mjs 8251 stage1-dist`，打开[本机独立测试档](http://127.0.0.1:8251/play/?campaign=internal)。第 11—100 关继续沿用 V0.25.0。原版构建仍可用 `npm run build:player`。

[试玩与对照](docs/v0251/README.md) · [逐关可视化](docs/v0251/curve.html) · [20 项验收记录](docs/v0251/checklist.md) · [研发工具](docs/v0251/tool.md)

## 图鉴卡通立绘 · 首批美术评审

首批确认样张和当时的验收记录已归档，可查阅[八种动物立绘与剪影](assets/cartoon-gallery/preview.html)及[首批交付说明](docs/cartoon-gallery/README.md)。

# 动物捕捉器 V0.25.0 · 网页测试版

[独立静态玩家包](docs/v0250/distribution/animal-catcher-v0250-player-web.zip)包含正式百关、动物图鉴、教学与独立测试模式。解压后在含有 `index.html` 的目录运行 `python -m http.server 8081 --bind 127.0.0.1`，打开[本机游戏](http://127.0.0.1:8081/)。从完整工程重新构建可使用 `npm ci` 和 `npm run build:player`，静态输出位于 `player-dist/`。

[部署与回滚](docs/v0250/deployment.md) · [玩家测试手册及反馈](docs/v0250/player-test.md) · [30 项验收结果](docs/v0250/acceptance.md) · [测试与百关回归](docs/v0250/regression.md) · [加载实测](docs/v0250/performance.md) · [设备范围及已知问题](docs/v0250/known-issues.md)

## 历史版本

# 动物捕捉器 V0.24.3 · 单机版

解压完整工程后，在工程根目录运行下列命令，打开[本机游戏](http://127.0.0.1:8081/play/)。

```powershell
node scripts/v0242/serve-player.mjs
```

独立玩家 ZIP 在 `docs/v0243/distribution`。它包含 100 个正式关卡、100 张图鉴展示图、100 张剪影、游戏代码和原音乐。首次完整加载后可断网挑战。研发工程保留全部 500 张动物素材、编辑器、历史样例、后台和 Git 历史。

[Windows 运行与复测说明](docs/v0243/README.md) · [32 项验收与已知限制](docs/v0243/acceptance.md) · [性能和包体前后对照](docs/v0243/performance.md) · [存档可靠性](docs/v0243/save-offline.md) · [V0.24.2 历史说明](docs/v0242/README.md)

## V0.24.1 历史交付

# 动物捕捉器 V0.24.1 · 在线关卡发布及动物资料管理

本版首次启动时从 100 Challenges V2 导入 100 个正式关卡、四类 100 种动物及 500 张 PNG。管理后台可编辑工作版本、校验通关证明、预览、发布及回滚。在线玩家在新挑战时读取最新有效发布，进行中的挑战继续使用开局版本。

```powershell
python infra/init-env.py
docker compose up --build -d --wait
docker compose run --rm migrate npm run admin:create -- --username operator --role admin
```

全新安装按以上顺序执行。升级已有 V0.24.0 时保留原私有环境文件、项目名与具名卷，沿用原管理员。在本机分别打开 [策划后台](http://127.0.0.1:8080/) 和 [在线玩家](http://127.0.0.1:8081/play/)。游戏与编辑器仍支持在工程根目录通过 `npm ci` 和 `npm run dev` 独立运行。

[本版交付报告与已知限制](docs/v0241/README.md) · [31 项验收](docs/v0241/acceptance.md) · [启动、升级和回滚](docs/v0241/deployment.md) · [内容 API](docs/v0241/content-api.md) · [后台使用说明](admin/README.md)

## V0.24.0 历史说明


游戏和编辑器在项目根目录通过 `npm ci`、`npm run dev` 启动，继续使用本机原有存档。此版本增加独立的 Fastify 管理 API、PostgreSQL 数据库和 Vue 3 管理后台。首次部署从空业务库启动，使用 CLI 创建管理员。

安装支持 Linux 容器的 Docker Compose 后，可在项目根目录执行：

```sh
python infra/init-env.py
docker compose up --build -d --wait
docker compose run --rm migrate npm run admin:create -- --username operator --role admin
```

使用刚创建的账号打开 [本机管理后台](http://127.0.0.1:8080)。后台首页和系统审计查询真实 API；另外五个业务入口显示待开发。游戏、图鉴、运营存档和关卡编辑仍在本地运行。现有玩家沿用原浏览器、地址和端口即可继续原进度。

[本版验收与已知限制](docs/v0240/README.md) · [部署和备份恢复](docs/v0240/deployment.md) · [数据库 ER 图](docs/v0240/database-er.svg) · [API 文档](docs/v0240/api.md) · [管理后台截图](docs/v0240/browser/README.md)

## 历史交付记录

# 动物捕捉器 V0.23.8 · 游戏体验打磨版

从首页进入百关挑战，选择「开始教学」可体验五个互动场景。「设置 → 测试与数据」提供本地匿名事件导出及独立内测入口。100 张关卡画布、队列和五槽通关证明沿用百关 V2。

在项目根目录运行 `npm ci`、`npm run dev` 后打开首页。使用原浏览器、原地址和原端口可继续旧存档。独立测试地址为 `/game/?campaign=internal`，编辑器入口为 `/editor/`。

[版本验收报告与限制](docs/v0238/README.md) · [运行、内测与复测](docs/v0238/reproduce.md) · [五课操作记录](docs/v0238/tutorial/README.md) · [埋点字典及示例数据](docs/v0238/analytics/README.md)

## 此前版本记录


# 动物捕捉器 · 百关挑战难度复评与二次优化

首页进入新版百关挑战。项目基于 V0.23.7.3，随包提供原版与新版各 100 关、两版评分、可重放的五槽通关证明和已经构建好的 `dist/`。新版重新编排 22 关，最高 V2 实测分为 77，专家线为 81。[逐关评估与未达标结果](docs/difficulty-v2/REPORT.md) · [100 关机器可读对照表](campaign/expert100-v2/comparison.json) · [公式、理论上限与校准](docs/difficulty-v2/formula.md)

## 运行

使用 Node.js 22.12 或更高版本，在项目根目录执行以下命令，打开终端给出的本机地址。

```sh
npm ci
npm run dev
```

| 入口 | 用途 |
|---|---|
| `/` 或 `/game/?campaign=visible-bonds` | 当前百关挑战（V0.26.2.1 可视绑定规则） |
| `/game/?campaign=expert100-v2` | 历史难度 V2 百关回归目录 |
| `/game/?campaign=expert100` | 保留原始关卡的百关挑战 |
| `/editor/` | 编辑和分析草稿。在关卡分析工作区取得有效通关证明，使用独立 V2 面板运行或取消分析、导出结果 |
| `/game/` | 原有的本地运营目录 |

也可使用 Python 在项目根目录运行 `python -m http.server 5248 --bind 127.0.0.1 --directory dist`，打开 `http://127.0.0.1:5248/`。升级时请在原浏览器、原地址和原端口运行新版，以继续读取原有通关记录、收藏和进行中的挑战。[存档兼容与浏览器实测](docs/difficulty-v2/compatibility.md)

## 数据与复核

- [新版关卡配置](campaign/expert100-v2/levels/)和[逐关通关证明](campaign/expert100-v2/proofs/)按编号 001–100 对应。原始内容和旧版分析保存在 `campaign/expert100/`。
- [逐关完整分析](campaign/expert100-v2/reports/)包含覆盖率、决策分支、压力、四种策略、评分区间与重排证据。[独立种子复测](campaign/expert100-v2/holdout.json)提供另外 400,000 局的结果。
- [复测和内容制作命令](docs/difficulty-v2/reproduce.md) · [测试记录](docs/difficulty-v2/logs/tests.txt) · [生产构建记录](docs/difficulty-v2/logs/build.txt) · [原版文件指纹](docs/difficulty-v2/baseline.json)。
- 下载包中包含 Git 历史，可在解压后的项目目录运行 `git clone -b content/difficulty-v2 git-history/project.bundle ../animal-catcher-v2-source` 恢复源码仓库。

## 历史版本说明


# 动物捕捉器 · 百关挑战内容版

在 V0.23.7.3 上制作了 100 个正式可玩动物关卡。运行 `npm ci` 和 `npm run dev`，打开终端给出的首页进入挑战。编辑器仍在 `/editor/`。预构建版本和本地存档说明见[启动与制作指南](docs/expert100/WORKFLOW.md)。

[逐关验收与评分边界](docs/expert100/REPORT.md) · [100 关管理表](campaign/expert100/management.json) · [通关证明及分支分析](campaign/expert100/reports/) · [完整发布包](public/expert100/release.json)

以下保留基础版本的技术与验收记录。

# 动物捕捉器 V0.23.7.3 · 高清像素画还原

在编辑器打开 **图片生成 → 高清像素画还原**，上传放大的像素图或高清动物图。可在原图上取色，锁定六个色槽，比较最近邻、色块投票、网格还原和普通转换，以及不同目标尺寸。确认后创建草稿或覆盖当前草稿，回到画布即可继续绘制。原生六色 PNG 仍保留专用无损入口。

本次在素材库版提交 `cda36c5` 上增量开发，沿用 V0.23.7.3 版本号。Windows Chrome 已实测策划原图和另外五个样例，全量测试 534 项通过。查看[小鸡前后对照](docs/acceptance-hd/chick-comparison.png)、[六类素材对照](docs/acceptance-hd/six-samples.png)及[算法、复测命令和已知限制](docs/acceptance-hd/README.md)。

## 动物素材库与工程启动

在编辑器左侧打开 **动物素材库**，按分类、名称或图鉴编号选择动物，再选 S（22×22）、M（26×26）或 L（28×28）。右侧从所选 PNG 实时读取有效像素、六个颜色及最小 ΔE00。点击 **创建关卡草稿** 即可开始绘制或编排捕捉球。**应用至当前草稿** 需确认，可一次撤销画布及动物关联。

**应用图鉴图片与剪影** 会成对保存对应的 512×512 PNG 至动物资料工作目录。正式游戏读取策划另行发布的版本。筛选“尚未制作正式关卡”时，工作目录或已发布目录中已有该动物关联记录的条目均被排除，停用及归档记录也算已制作。

安装 Node.js 22.12 或更高版本，在项目根目录执行 `npm ci`、`npm run dev`，进入 `http://127.0.0.1:5173/editor/`。运行 `npm test`、`npm run build` 可复核测试与构建，交付包还包含可直接预览的 dist。

基线为 V0.23.7.2 的 Git 提交 `bcdf6c7`。本版通过 518 项自动化测试和 300 次实际浏览器草稿导入。复测步骤、逐像素报告、500 个素材的生产路径校验和浏览器截图见[本版验收报告](docs/acceptance-v0237.3/README.md)。

## V0.23.7.2 原生图片导入历史说明

在关卡编辑器打开 **图片生成**，上传六色动物 PNG。默认入口会读取原始宽高和 RGBA，并在应用前逐格验证草稿。查看屏幕上的差异数、透明区域、实际颜色和最小 ΔE00，再选择 **创建新关卡草稿** 或 **应用至当前草稿**。覆盖草稿支持撤销。照片、裁剪、去背景和调色操作可从 **普通图片转换** 进入。

使用 Node.js 22.12 或更高版本，在项目根目录运行以下命令。打开 `http://127.0.0.1:5173/editor/` 即可使用编辑器。

```sh
npm ci
npm run dev
```

运行 `npm test` 和 `npm run build` 可复核自动化测试和生产构建。交付包也附带已构建的 `dist/`，安装依赖后可用 `npm run preview` 在 4173 端口预览。源码基线为动物素材库完成后的 `15079b0`，版本显示为 V0.23.7.2，npm 包使用兼容 SemVer 的 `0.23.7-2`。

本版在 Windows 的 506 项测试全部通过。Chrome 实际创建了 24 份样例草稿，独立解码比对 15,552 格，差异为 0。验收记录包含适用范围、复测命令以及修复前后截图。[验收与根因分析](docs/acceptance-v0237.2/README.md)

## V0.23.7 运营系统历史说明

基于 V0.23.6 正式版本增量开发，保留完整 Git 历史、原386项测试、35项主任务和14项并行吸附历史验收资产。本版新增体力、独立道具库存、失败救援、统一激励广告接口、分类图鉴奖励及七日累计签到。

Windows实际验收完成：**490项测试全部通过（原386项＋新增104项，0跳过），生产构建成功，40项验收通过，39个保护文件哈希不变。** 原30关、原第31关、A/B/C样例及难度分析回归通过。见 [40项验收表](docs/acceptance-v0237/acceptance.md)、[实际命令汇总](docs/acceptance-v0237/final/verification-summary.json) 和 [浏览器操作记录](docs/acceptance-v0237/browser-record.md)。开发前基线复测另存于 [前置复测](docs/acceptance-v0237/preflight.md)，其中“待批准”描述保留当时审查时点；救援方案此后已获用户同意并完成实现及验收。

## 启动与验证

需要 Node.js 22.12+。本项目使用 Vue 3、TypeScript、Vite；无需服务器或外部广告账号。

```powershell
npm.cmd ci
npm.cmd run dev
```

编辑器：<http://127.0.0.1:5173/editor/> 。正式游戏：<http://127.0.0.1:5173/game/> 。不要直接双击 HTML。Linux/macOS 命令使用 `npm`；没有对应系统实际执行记录时，不声明这些平台已验收。

```powershell
npm.cmd test
npm.cmd run build
npm.cmd run verify:protected
npm.cmd run verify:levels
npm.cmd run verify:manual
npm.cmd run verify:bonds
node scripts/verify-browser-bonds.mjs
npm.cmd run verify:analysis
npm.cmd run verify:browser-analysis
npm.cmd run verify:browser-operations
node scripts/verify-browser-economy.mjs
npm.cmd run preview
```

生产预览默认端口4173。执行 `npm ci` 前请停止本工程的 Vite，避免 Windows 文件占用。历史 `verify-browser-*` 脚本及本版 `verify-browser-economy.mjs` 复核已留档的真实浏览器记录，**不会重新驱动浏览器**。V0.23.7 的页面操作已独立执行并留存54组编号证据，含390×844响应式尺寸；没有宣称实体手机、Safari或微信验收。七日签到、日期回拨及每日额度边界通过实际自动化时钟测试验证，不声称浏览器连续经过七天。

## 默认正式目录与历史数据

正式运营目录初始为空，首页显示“新关卡准备中”。策划通过编辑器“正式关卡管理”自行导入或从草稿创建关卡；代码不会自动制作、启用或发布正式第1—30关。

原30关 JSON、原第31关、A/B/C绑定样例、求解和难度分析资产完整保留。编辑器仍能查看和复制历史关卡；`/game/?history=1` 是隔离的历史测试入口，不写入正式玩家收藏、体力或库存。`examples/v0237-acceptance/` 是临时验收夹具，不会自动成为正式运营内容。验收收尾已在专用浏览器源地址归档或停用全部10条测试关卡并重新发布，当前启用0关；默认工程目录始终为空。

预置动物资料仍为四类各25种、合计100种，稳定动物ID和图鉴收藏机制不变。未配置正式素材的动物使用统一待开放占位图；资料条目不等于100套正式美术。V0.23.6 正式关卡管理、图片处理和图鉴说明见 [原版README存档](docs/acceptance-v0237/README-v0236-baseline.md)。

## 玩家运营功能

### 体力

默认初始5点，上限5点，每20分钟恢复1点；离线恢复遵循相同规则。进入关卡和成功通关不扣体力。受体力限制的会话在最终失败时扣1点，开始有效操作后主动退出也扣1点；待救援不立即扣除。

前5个已启用关卡、已通关关卡重玩、编辑器试玩和历史测试免费。体力为0只限制需要体力的新正式挑战。首页展示体力和恢复倒计时；完整观看测试广告默认补2点，每日最多5次，不超过上限。

编辑器“运营参数”可关闭体力系统，便于无限体力测试。新手保护和重玩免费资格按会话开始时快照；调整参数后应开始新挑战验证新配置。

### 道具库存与奖励

新玩家四种道具默认各3个，仅赠送一次。撤销、增加槽位、随手拿、捕捉网保持原玩法，实际有效操作与扣减记录一同提交；无效操作不扣库存。V0.23.6 已有正式道具库存迁移实际余额，不再次领取新玩家赠送。

“道具背包”展示库存及获取/消耗流水，并提供各道具测试广告入口。每日签到为七日累计循环，中断不重置，每个本地自然日只能领取一次。图鉴奖励按每个分类的唯一收藏动物数量5/10/15/20/25档领取，各档只领一次；25档默认获得分类收藏徽章和四种道具各1个。

### 失败救援

共享引擎确认稳定失败后进入待救援界面。玩家可以观看测试广告复活或放弃。默认每局最多复活一次，按已确认的确定性策略转移两颗未完成球到独立救援槽，释放对应普通槽。

救援区和普通区共用原引擎确认的像素归属与消除顺序，并可同时播放吸附。空救援槽不接受新球入场，不等于额外两个普通槽。未完成绑定伙伴必须整对转移，绑定引用保留。救援区仍有球期间延后创建新动态绑定，清空后恢复原阈值与候选逻辑；这项策略已由用户批准。

无法形成合法两球组合、无法继续选择或复活次数耗尽时，不展示无效的复活广告承诺。待救援、已复活及终局都保存在唯一挑战会话中；重复广告回调和重复终局不能重复发奖或扣体力。详见 [已确认救援技术方案](docs/acceptance-v0237/rescue-proposal.md)。

### 统一广告接口

所有激励场景通过 `AdService`：体力、失败复活、撤销、增加槽位、随手拿、捕捉网。当前适配器明确标记“测试广告”，支持完整观看、提前关闭、加载失败和播放失败；只有完整观看并通过事务校验才能领取奖励。

未接入真实广告平台、强制插屏、充值或付费系统。以后可替换适配器接入真实SDK，奖励流水和幂等事务仍由运营层负责。详见 [广告接口文档](docs/acceptance-v0237/ad-interface.md)。

## 运营配置与存档

运营参数集中在 `packages/economy/config.mjs`，编辑器“运营参数”提供开关、数值、奖励配置及单独导入/导出。导入和恢复默认只修改表单，保存通过校验后才生效；配置页面不会创建玩家或发初始道具。

正式数据继续使用 `animal-catcher-operations-v1`，数据库升级至版本2，在原 `workspace`、`published`、`player` 之外增加独立 `economy` 和 `economyConfig` 仓库。原通关/收藏、稳定ID及历史 localStorage 键不删除、不重新映射；旧正式库存仅首次迁移。编辑器试玩使用独立临时运营状态。

仅同一浏览器、同一协议/主机/端口共享本地发布和玩家数据。5173、4173及其他端口或设备不会自动同步。游戏设置页可导出运营存档；配置、正式关卡发布包和玩家记录分别备份。当前未提供运营备份的玩家导入界面。

- [参数范围、默认奖励及生效规则](docs/acceptance-v0237/operations-config.md)
- [存档结构、迁移、原子结算和时间限制](docs/acceptance-v0237/player-save.md)
- [已知限制](docs/acceptance-v0237/known-issues.md)

## 共享引擎、并行动画与分析

原39个受保护文件继续作为不可更改基线。救援位于新增 `packages/runtime-rescue/`，复用原 `createRules` 的选择、消除、调度和绑定原语；不修改正式关卡协议。

五槽无道具求解、正式发布门禁和难度分析仍使用原基础规则，不把道具、广告或复活计入可解性证明。原五球同时吸附能力保留，两个区域按每球独立任务播放，全局粒子数继续受限；重开、撤销及退出清理旧动画代号，避免旧回调重复释放槽位。

## 验收资料与Git

- [V0.23.7 40项验收表](docs/acceptance-v0237/acceptance.md)：40项通过，按实际自动化和浏览器证据分别记录。
- [最终测试日志](docs/acceptance-v0237/final/17-test-release.log)、[构建日志](docs/acceptance-v0237/final/16-build-final.log)及[39文件哈希](docs/acceptance-v0237/final/protected-sha256.json)。
- [浏览器操作记录](docs/acceptance-v0237/browser-record.md)及[证据交叉复核](docs/acceptance-v0237/browser-verification.json)：12组交叉检查通过，复核本身不代替实际浏览器操作。
- [修改文件清单](docs/acceptance-v0237/changed-files.md)：代码、文档与验收资产分类。
- `docs/acceptance-v0237/baseline/`：开发前386项测试、构建、保护文件和历史回归日志。
- `docs/acceptance-v0237/browser/`：本版本实际浏览器截图与操作证据；不得用历史截图冒充。
- [V0.23.6 35项主任务＋14项并行动画验收](docs/acceptance-v0236/acceptance.md)及[真实浏览器报告](docs/acceptance-v0236/browser-report.md)完整保留。
- V0.23.6 基线提交：`cffc42df3d9311a97743352205c5ebbc805d4c42`。V0.23.7 前置复测提交：`9357c94`；功能与验收提交：`7752794`。见 [Git及交付记录](docs/acceptance-v0237/git-record.md)。ZIP包含生产构建、完整历史bundle和SHA-256清单，不包含node_modules。

本阶段仅完成 V0.23.7；不开发服务器、账号、云存档、真实广告SDK、付费、排行榜、社交分享、微信适配或下一版本内容。
