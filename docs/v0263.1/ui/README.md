# 首页与挑战界面操作对照

[首页四图对照](home-comparison.png) · [挑战界面四图对照](battle-comparison.png)。每张对照图从左至右为旧微信版、新微信版、旧网页版、新网页版。同一端的前后截图使用同一桌面浏览器、390 × 844 逻辑像素和 DPR 2。图中画面取自交付的实际生产构建；原图及 SHA-256 分别在 [before](before/) 和 [after](after/)。

微信画面预留系统胶囊和安全区域，顶部留白对应被预留的空间。测试宿主没有绘制微信系统胶囊。网页版画面来自本机静态托管资源。两端均使用触摸输入；设备视口由 Windows Chrome 模拟，实体手机扫码及听感待策划复验。

## 实际操作

| 场景 | 记录 |
|---|---|
| 首页与挑战 | 先从新存档进入首页，待真实图鉴图像绘制后截图。点击开始，再截第 1 关初始状态。截图包含完整视口。[微信](after/wechat.json) · [网页](after/web.json) |
| 顶部布局与点击 | 320 × 568、390 × 844、430 × 932 逐一触摸书本、齿轮、玩法说明和关闭按钮。测量图标实际绘制边界及设置卡片中心。微信另提供不同大小的胶囊、安全区及 DPR。[微信](after/wechat-actions.json) · [网页](after/web-actions.json) |
| 音乐及音效 | 在设置独立切换两项，操作真实媒体并观察播放/暂停；重载后打开设置检查保留值。挑战中打开设置后，原盘面保留。[微信设置截图](after/wechat-settings.png) · [网页设置截图](after/web-settings.png) |
| 微信存档升级 | 用 V0.26.3 正式包实际领取签到、关闭两个声音开关、通关第 1 关收集小鸡、第 2 关消耗道具。导入同一批旧键后核对收藏、通关记录、签到历史、体力、非默认道具库存和两项音频偏好。[旧版操作](before/legacy-operations.json) · [新版核对](after/wechat-actions.json) |
| 网页存档升级 | 旧版通过真实按钮签到并用掉一件增加槽位道具。保留浏览器标签和同源 IndexedDB，将同地址的静态文件更换为新发行文件再刷新，核对签到历史、体力、库存及流水。此用例关闭 Service Worker 以确定加载新版。[记录](after/web-actions.json) |
| 道具 | 新建独立微信玩家，使用四种道具，观察六槽、撤回后棋盘、下层取球及捕捉网消除。四项成功操作后各扣一件。空库存样本点击捕捉网只显示捕捉网获取弹窗；点击正式版不可用广告后库存与广告流水均未变化。[零库存截图](after/wechat-item.png) · [数据](after/wechat-actions.json) |

## 复验命令

从完整工程根目录执行。首个参数为存放对应版本工程的目录。关闭本次脚本创建的独立浏览器上下文时清理临时测试数据；旧版操作导出的测试存档在本目录供复验使用。

```powershell
node scripts/v0263.1/capture-ui.mjs before ../v0263
node scripts/v0263.1/legacy-wx-save.mjs ../v0263/wechat-minigame/dist
node scripts/v0263.1/capture-ui.mjs after .
node scripts/v0263.1/wx-interactions.mjs
node scripts/v0263.1/web-interactions.mjs ../v0263/player-dist player-dist
node scripts/v0263.1/compare-ui.mjs
```
