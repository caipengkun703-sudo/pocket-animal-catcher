# 口袋动物捕捉 V0.29.0 · 游戏圈验收

本版本新增的首页草地场景、正式收藏展示及点击互动见[首页验收记录](home-scene/验收记录.md)。当前正式预览脚本指纹为 `724b392d`。
首页右上三个入口依次为微信游戏圈、玩法说明、设置。书本和齿轮继续响应原有操作。游戏圈按钮仅在可见的首页显示；进入挑战、图鉴、选关、弹窗或后台时隐藏。

## 构建及复核

本地最新交付基线为 V0.28.1，提交 `f8dc866`。本次集成在 `release/v0290-gameclub` 分支完成。微信正式设置、行为数据导出及项目描述的版本均为 V0.29.0。游戏圈专项当时的复测预览可用游戏脚本指纹前八位 `a1c2314a` 识别，设置中导出的 `gameClubAudio.revision` 为 2。

| 已执行项目 | 实际结果 |
| --- | --- |
| 全部自动化测试 | 1,162 项通过，0 失败、0 跳过 |
| 游戏圈与原生播放器专项测试 | 24 项通过，包含按钮复用、安全区、不可用降级、声音中断、缺失或晚到的通知、播放器首次恢复失败 |
| 生产包浏览器交互 | Chromium 离线加载实际游戏构建，模拟微信原生按钮和生命周期，实际播放打包音频。验证相邻按钮、弹窗、后台、两路声音及旧存档 |
| 正式关卡 | 100/100 五槽无道具通关；4,698 步，逐关指纹、动物映射及完整重放结果与 V0.28.1 一致 |
| 捕捉体验 | 92,400 条完整合法操作路径全部通关，四组共 4,000 局模拟全部通关，证明与基线一致 |
| 保护文件 | 39/39 个文件 SHA-256 与受保护基线一致 |
| 编译与签发 | 微信生产构建通过，开发者工具签发对应预览码，回执共 24,574,964 字节。网页版和编辑器生产构建通过 |
| 真机 | 2026-12-05，策划确认 iPhone 18 Pro 和安卓微信均通过本轮真机复测。 |

[游戏圈配置说明](游戏圈配置.md) · [真机操作记录](真机操作记录.md) · [构建与内容核对](validation.json) · [浏览器操作及播放记录](canvas-flow.json) · [微信预览回执](preview-receipt.json)

## 复验命令

在仓库根目录使用 PowerShell 执行。预览要求本机微信开发者工具已登录并开启服务端口。

```powershell
npm ci
npm test
npm run verify:protected
npm run build
npm run build:wechat
npm run verify:wechat
$env:AC_QA_OUTPUT='docs/v0290'
node wechat-minigame/tests/campaign-replay.mjs
node scripts/v0281/verify-practice.mjs
node wechat-minigame/tests/game-club-browser.mjs
npm run preview:wechat
```

官方圈名、扬声器听感和平台流量主资格以真实客户端及公众平台为准。浏览器使用的微信原生控件替身只存在于研发测试目录。

## 首页顶部样式

以策划提供的 390×86 参考图为准。顶部薄荷绿底色，左侧奶油色体力胶囊，右侧是带标签的绿色双对话框、蓝色书本和紫色齿轮。标签和图标共用点击区域。截图取自 Chrome 运行实际微信构建时的测试宿主，原生图片按钮由宿主使用构建内同一张 PNG 绘制。

![390 像素宽的首页顶部](home-toolbar.png)

## 手机无法复制时

使用独立声音诊断预览扫码。进出游戏圈复现问题后点「设置 → 导出测试记录」，微信会弹出可直接截图的声音摘要，不需要剪贴板权限。诊断包与玩家包分别生成和签码，运行的游戏逻辑、声音设置、资源及 AppID 相同。

```powershell
node wechat-minigame/build.mjs --club-audio
node wechat-minigame/preview.mjs --club-audio
node wechat-minigame/tests/game-club-diagnostics.mjs
```
