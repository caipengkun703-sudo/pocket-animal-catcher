# 口袋动物捕捉 V0.29.0 · 游戏圈验收

首页右上三个入口依次为微信游戏圈、玩法说明、设置。书本和齿轮继续响应原有操作。游戏圈按钮仅在可见的首页显示；进入挑战、图鉴、选关、弹窗或后台时隐藏。

## 构建及复核

本地最新交付基线为 V0.28.1，提交 `f8dc866`。本次集成在 `release/v0290-gameclub` 分支完成。微信正式设置、行为数据导出及项目描述的版本均为 V0.29.0。最新复测预览可用游戏脚本指纹前八位 `209a39f6` 识别，设置中导出的 `gameClubAudio.revision` 为 2。

| 已执行项目 | 实际结果 |
| --- | --- |
| 全部自动化测试 | 1,162 项通过，0 失败、0 跳过 |
| 游戏圈与原生播放器专项测试 | 24 项通过，包含按钮复用、安全区、不可用降级、声音中断、缺失或晚到的通知、播放器首次恢复失败 |
| 生产包浏览器交互 | Chromium 离线加载实际游戏构建，模拟微信原生按钮和生命周期，实际播放打包音频。验证相邻按钮、弹窗、后台、两路声音及旧存档 |
| 正式关卡 | 100/100 五槽无道具通关；4,698 步，逐关指纹、动物映射及完整重放结果与 V0.28.1 一致 |
| 捕捉体验 | 92,400 条完整合法操作路径全部通关，四组共 4,000 局模拟全部通关，证明与基线一致 |
| 保护文件 | 39/39 个文件 SHA-256 与受保护基线一致 |
| 编译与签发 | 微信生产构建通过，开发者工具签发对应预览码，回执共 24,550,729 字节。网页版和编辑器生产构建通过 |
| 真机 | iPhone 18 Pro 最新修复预览仍反馈无声，未通过；安卓待反馈。已请求同次运行的音频记录 |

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
