# 口袋动物捕捉 V1.0.0

本次正式生产包以已验收的 RC 为基线。微信开发者工具导入交付包内的 `wechat-minigame/dist`。

[正式构建、最终回归与上线说明](../docs/v100-release/README.md)

## 已验收的 V1.0.0 RC
微信小游戏含 125 关、五类动物图鉴和独立试玩关。零库存道具支持点击“看视频”获取并直接使用。

[候选版运行说明、真机预览与验收报告](../docs/v100-rc/README.md)

# 口袋动物捕捉 V0.30.1 微信小游戏

从工程根目录运行 `npm ci` 和 `npm run build:wechat`，再将此目录下的 `dist` 导入微信开发者工具。正式构建使用已配置的三个广告位。

[交付与真机预览](../docs/v0301/README.md) · [六个广告入口与开发测试方法](../docs/v0301/广告配置及奖励.md)

## V0.26.3.1 历史说明

[最终失败体力结算修复、同条件复现与 iOS 真机待验说明](../docs/v0263.1/ios-energy/README.md)

本次交付包含 10 分钟体力恢复与满槽点击修复。[最新验收与真机预览说明](../docs/v0263.1/capacity/README.md)

首页的三个入口已移至动物展示框外，最终失败仅显示“重新挑战”和“返回首页”。[本次补充验收与两端截图](../docs/v0263.1/supplement/README.md)

本机微信开发者工具导入 `D:/AnimalCatcher/v0263.1-ui/wechat-minigame/dist`。解压交付 ZIP 后选择 `wechat-dist/`。已同步更新的网页版在 `player-web/`，可以静态托管。两端均沿用已有玩家存档。

[20 项验收与运行说明](../docs/v0263.1/README.md) · [首页与挑战对比截图](../docs/v0263.1/ui/README.md)

# 动物捕捉器 V0.26.3 · 微信小游戏性能与资源优化

微信开发者工具可直接导入 `D:/AnimalCatcher/v0263/wechat-minigame/dist`。在其他电脑上请选择交付 ZIP 中的 `wechat-dist/`。正式包使用本地存档，测试广告和故障复验使用隔离的 `wechat-dist-test/`。两份预览码分别位于 ZIP 的 `preview/` 和 `preview-test/`。

[运行说明、性能证据和 30 项验收](../docs/v0263/README.md)

# 动物捕捉器 V0.26.2.1 · 斜对角绑定与退出确认

本机微信开发者工具可直接导入 `D:/AnimalCatcher/v0262.1-diagonal/wechat-minigame/dist`。从本版 ZIP 解压后，选择 `wechat-dist`。带模拟广告的隔离测试包位于 `wechat-dist-test`。在工程根目录运行 `npm ci`、`npm run build:wechat` 可重建正式包。

新挑战中，静态与动态绑定首次生效均要求两颗球分别位于第一、第二行及相邻两列。预设可以等到补位后激活。先取一端会取消尚未生效的预设。已生效的斜线可随补位变为横线，并继续按原伙伴联合选取。进行中的旧挑战按保存的关卡版本恢复。

退出确认弹窗按整个屏幕居中；“继续挑战”和“退出挑战”使用相同尺寸。关卡调整记录、逐关证据、截图及本版实体手机验收状态见[合并验收报告](../docs/v0262.1/diagonal/README.md)。[前一版三格可视绑定报告](../docs/v0262.1/visibility/README.md)保留供历史对照。

## 微信小游戏 V0.26.2

在微信开发者工具选择「小游戏 → 导入」，选择正式目录 `D:\AnimalCatcher\v0262\wechat-minigame\dist`，点击「编译」。测试包为 `D:\AnimalCatcher\v0262\wechat-minigame\dist-test`。从 ZIP 直接导入时分别选择 `wechat-dist` 和 `wechat-dist-test`。两个存档隔离。

从源码构建时在工程根目录安装锁定依赖并执行下列命令。首次配置 AppID，可在 `wechat-minigame/appid.local.txt` 写入自己的正式小游戏 AppID，再构建。该本机文件不进入 Git 历史。

```powershell
npm ci
npm run build:wechat
npm run build:wechat:test
npm run verify:wechat
npm run preview:wechat
npm run preview:wechat:test
```

两条预览命令调用本机已登录的微信开发者工具；可用 `WECHAT_DEVTOOLS_CLI` 指定其 cli.bat。正式包可体验正常游戏、收藏、体力、道具与签到。独立开发包的“测试广告”支持完整观看、提前关闭与失败，用于道具、补充体力和救援验收。音乐与音效沿用原设置，V1 存档首次打开自动迁移。首批 3 关沿用已确认的优化数据，后续均用上版确认的关卡。

[40项验收与真机试玩路径](../docs/v0262/README.md) · [同屏幕比例对照](../docs/v0262/comparison/README.md) · [存档与故障回退](../docs/v0262/微信本地存档与运营验证.md)

## 既往版本资料

### V0.26.1.1

## 在本机试玩

1. 打开微信开发者工具，选择「小游戏 → 导入」。工程目录为 `D:\AnimalCatcher\v0261.1\wechat-minigame\dist`。移动或解压后选择同时含有 `game.js`、`game.json` 和 `project.config.json` 的小游戏构建目录。
2. 用已获授权的微信账号登录，保留项目正式 AppID，点击「编译」。第一次启动显示首页，点「开始捕捉」直接进入第一关。已有进度的玩家可以继续挑战。
3. 点击「预览」并用手机微信扫码。首触后检查音乐；在设置中分别开关音乐与音效。连续点击可以选取的球，观察色块飞向对应槽位、容量递减及球完成退场。切后台再返回，检查对局和声音是否恢复。记录手机型号、微信版本及观察结果。[真机待验与整体验收](../docs/v0261.1/README.md)
4. 本版沿用网页原曲，进入战斗后继续循环。小游戏内有独立音乐与音效开关。网页仅提供一首原曲和实时合成的音效。[音频来源与实测](../docs/v0261.1/audio/README.md)

## 本版构建及复验

需要 Windows 本机 Node.js 22.12 或更新版本。从工程根目录执行：

```powershell
cd D:\AnimalCatcher\v0261.1
npm ci
npm run build:wechat
npm run verify:wechat
npm run test:wechat
node wechat-minigame/tests/campaign-replay.mjs
```

编译输出位于 `wechat-minigame/dist`。新机器可将正式 AppID 单独写入 `wechat-minigame/appid.local.txt`。登录开发者工具并开启服务端口后，运行 `npm run preview:wechat` 重新获取微信预览码。预览命令可接受开发者工具 `cli.bat` 的完整路径。本机最近一次生成的码可以从 `wechat-minigame/preview-local/latest.txt` 查找。

[八组同尺寸画面对照](../docs/v0261.1/comparison/README.md) · [单球及多球录屏](../docs/v0261.1/motion/README.md) · [六种竖屏触控与编辑器实测](../docs/v0261.1/screen-checks/README.md) · [视图测试变更与旧版复跑](../docs/v0261.1/ui-reference/test-history.md)

## V0.26.1 百关版历史记录

以下导入路径、独立教学、音轨及验收说明均对应此前交付的 V0.26.1。

### 导入开发者工具

1. 本机打开微信开发者工具，选择「小游戏 → 导入项目」，选中 `D:\AnimalCatcher\v0261\wechat-minigame\dist`。解压至其他位置时，选择对应的 `wechat-minigame\dist`。该目录下可以同时看到 `game.js`、`game.json` 和 `project.config.json`。
2. 使用有项目权限的微信账号和本机已配置的正式小游戏 AppID，点击「编译」。首页「开始捕捉」进入当前关，「选择关卡」可滚动查看全部 100 关。已通关关卡支持重玩。
3. 在开发者工具点击「预览」，或使用本机生成的[微信官方预览码](preview-local/animal-catcher-preview.jpg)。手机首次获取主包或后续未安装的图鉴分包时需要连接微信。所有关卡数据随主包安装，运行与存档均在本机完成。
4. 预览码过期后重新生成。Windows 安装目录、微信账号和工具端口可能因设备而异。命令行预览、回执核对及有效预览码的位置见下节。

### 重新构建及预览

在 Windows 安装 Node.js 22.12 或更新版本。从完整工程根目录执行以下命令，构建产物写入 `wechat-minigame/dist`。

```powershell
cd D:\AnimalCatcher\v0261
npm ci
npm run build:wechat
npm run verify:wechat
npm run test:wechat
node wechat-minigame/tests/campaign-replay.mjs
```

换电脑重新构建时，将自己的正式小游戏 AppID 单独写入 `wechat-minigame/appid.local.txt`。登录微信开发者工具，并在「设置 → 安全设置」启用服务端口。执行以下命令后，脚本核对官方回执中主包及十个分包的资源字节数，将最新预览码绝对路径写入 `wechat-minigame/preview-local/latest.txt`。

```powershell
npm run preview:wechat
```

如果命令未找到工具，可显式指定本机的 `cli.bat`。本电脑使用 `npm run preview:wechat -- "D:\微信\小游戏\微信web开发者工具\cli.bat"`。以上命令仅申请开发预览。

### 本版内容与数据来源

- 001—003 使用 V0.26.0 的队列、稳定 ID 与指纹。004—100 读取 `public/expert100-v2/release.json` 中启用的正式关卡。004—010 的独立候选优化成果仍保留在研发工程中。[正式数据来源](../docs/v0261/content.md)
- 棋盘、三行四列选球区、普通五槽、绑定球和胜负沿用共享引擎。每步只为引擎确认的吸附事件播放表现。关卡回放合计 4,576 次取球，核对了 54,184 个像素的吸附归属。[百关逐步报告](../docs/v0261/campaign-replay.json)
- 小游戏沿用现有 100 张 512×512 PNG 卡通立绘和 100 张对应剪影。前三关图鉴随主包，其余图鉴按需加载。两首音乐随主包安装。[本地包体明细](../docs/v0261/package-sizes.json) · [官方分包回执复核](../docs/v0261/preview-sizes.json)
- 首页「新手教学」可体验或重玩五个教学场景。正式关卡支持继续挑战、收集动物、查看图鉴和设置独立音乐、音效开关。微信正式体力与签到尚待 V0.26.2 适配，首页标出当前状态。教学中的救援可直接体验。[五课操作记录](../docs/v0261/tutorial/README.md)
- V0.26.0 的通关、收藏及进行中的对局继续使用同一套微信本地存储。网页版及编辑器分别通过 `npm run build:player` 与 `npm run build` 构建。[旧版实档升级复验](../docs/v0261/upgrade.json)

### 试玩记录与真机验收

微信开发者工具实际画面包括[小游戏首页](../docs/v0261/devtools-home.jpg)、[关卡列表](../docs/v0261/devtools-levels.jpg)、[列表滚动](../docs/v0261/devtools-scroll.jpg)、[第一关棋盘](../docs/v0261/devtools-stage-001.jpg)及[捕捉过程](../docs/v0261/devtools-capture.jpg)。

Windows Chrome 触控模拟已通过 001、005、010、025、050、075、100 的关卡选择、选球和通关。可查看[首页](../docs/v0261/browser/home.png)、[第五关绑定球](../docs/v0261/browser/stage-005.png)、[第百关动态绑定](../docs/v0261/browser/dynamic-100.png)、[帝企鹅通关结算](../docs/v0261/browser/capture-100.png)以及[七关测试环境与完整记录](../docs/v0261/browser/README.md)。

V0.26.0 的手机试玩已有策划反馈。本版新增百关、图鉴分包与新版界面，手机端仍待验收。扫码后建议依次检查以下项目，并记录机型、系统、微信版本与所玩关卡。

1. 从首页进入教学，分别打开和关闭音乐、音效。检查右上角胶囊及底部安全区，确认各按钮均可点击。
2. 连续点击可选球，观察轨迹是否进入对应槽位，以及绑定球联合取入后的数字、连线和结算。通关后查看新动物大图，再查看已安装分包中的立绘与剪影。
3. 在对局中切到微信会话、再返回游戏，检查声音与棋盘。退出小游戏后重新打开，使用「继续上次挑战」核对剩余像素、球列、库存及收藏。
4. 已安装图鉴分包后断网再挑战，检查关卡操作、已缓存图鉴及存档。首次加载后续图鉴的体验也请在有网时检查。

### V0.26.0 历史记录

原版工程位于 `D:\AnimalCatcher\v0260`，原导入目录为 `D:\AnimalCatcher\v0260\wechat-minigame\dist`。其范围是小鸡、赤狐和狮子前三关、六张 PNG、微信本地存档与基础音效。若需复现旧结果，在该历史工程运行旧版构建及预览命令。[V0.26.0 测试记录与截图](../docs/v0260/README.md)
