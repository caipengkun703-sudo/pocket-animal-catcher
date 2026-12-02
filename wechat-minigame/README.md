# 动物捕捉器 · 微信小游戏 V0.26.0

本阶段可以顺序挑战小鸡、赤狐、狮子。首页「开始捕捉」进入下一关，点击每列最前面的球吸附同色像素。五个捕捉槽位都被占满且无法继续行动时挑战失败。首次通关获得卡通图鉴，重复挑战保留原有收藏。新手保护覆盖这三关。道具从本机小游戏库存扣除，未接入广告的预览版没有广告补充或广告复活入口。

## 在当前 Windows 电脑试玩

1. 在微信开发者工具选择「小游戏」并导入 **D:\AnimalCatcher\v0260\wechat-minigame\dist**。该目录中的 `game.js`、`game.json` 和 `project.config.json` 同级，已配置本机提供的正式 AppID。
2. 点击「编译」，在模拟器点击「开始捕捉」。退出游戏再进入，可从首页「继续上次挑战」恢复。
3. 手机微信扫描 [官方真机预览码](preview-local/animal-catcher-preview.jpg)。如预览码过期，可在开发者工具点击「预览」，或在工程根目录执行 `npm run preview:wechat`。命令会打印最新预览图的路径，也会写入 `preview-local/latest.txt`。
4. 预览使用微信当前登录账号与项目权限。小游戏运行使用本地图片、关卡与存档。首次通过微信取得预览包和生成新预览码需要连接微信。

## 重新构建

从项目根目录运行以下命令。开发依赖要求 Node.js 22.12 或更新版本。

```powershell
cd D:\AnimalCatcher\v0260
npm ci
npm run build:wechat
npm run verify:wechat
npm run test:wechat
```

换电脑后可在 `wechat-minigame/appid.local.txt` 单独填写自己的正式小游戏 AppID，也可以先构建，再在开发者工具导入时配置。该文件、带 AppID 的构建目录和带时效的二维码保留在本机。CLI 预览使用微信开发者工具的服务端口，位置在「设置 → 安全设置」。已在当前机器上开启。若无法自动定位安装目录，可运行 `npm run preview:wechat -- "D:\微信\小游戏\微信web开发者工具\cli.bat"`。

## 工程与数据

- `src/main.ts`、`src/platform.ts` 与 `src/audio.ts` 连接微信首个原生 Canvas、触控、安全区、前后台切换、本地图片、音效与同步存储。整个游戏用一张主画布，空闲时停止请求动画帧。
- `src/session.ts` 通过 `packages/core`、`packages/runtime-rescue`、`packages/level-format` 处理选择、像素归属、消除、胜负和道具。画布仅播放由引擎确认的捕捉事件，飞行粒子最多同时显示 24 个。
- `build.mjs` 读取已有的 `campaign/v0251/stage1` 与 `assets/cartoon-gallery/catalog.json`，比对指纹、重放通关证明，再将三关的数据和六张 PNG 打包。运行包包含三张 512×512 卡通立绘及其剪影。
- 每次有效操作把棋盘、队列、道具、通关和收藏一起写入微信本地快照，保留上一份有效备份。小游戏使用独立键空间，网页存档与手机存档分别保存。
- 网页玩家端和关卡编辑器仍分别使用 `npm run build:player` 和 `npm run build` 构建。

[实测结果、模拟器截图与真机验收范围](../docs/v0260/README.md)
