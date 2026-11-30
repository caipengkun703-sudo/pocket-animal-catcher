# 百关双版本运行与玩家存档

启动项目后，首页打开新版 `/game/?campaign=expert100-v2`。原百关入口继续使用 `/game/?campaign=expert100`。策划本地目录 `/game/`、编辑器试玩和历史 30 关仍各有原入口。

同一浏览器、同一源地址下，两版使用已有的百关 IndexedDB。原有玩家升级时可以直接打开新版。浏览器、域名或端口变化会形成不同的存储空间。使用新端口测试时，要在原端口打开新版才能看到原进度。

| 数据 | V1 | V2 |
|---|---|---|
| 内置发行包 | public/expert100/release.json | public/expert100-v2/release.json |
| workspace、published 目录记录键 | current | expert100-v2 |
| 玩家收藏与通关记录 | player/current，以稳定 levelId 和 animalId 存储 | 同一份记录 |
| 体力、道具、签到、广告流水、待处理挑战 | economy/current | 同一份记录 |
| 运营配置 | economyConfig/current | 同一份记录 |

首次打开任一版本时，应用验证发布包完整性、素材与通关证明后写入该版本的目录。验证失败时原目录和玩家数据仍可使用。工作目录已暂存而发布中断时，再次打开会通过原事务发布流程继续。老存档直接沿用，不需要重新赠送体力、库存或收藏。

## 活动挑战

玩家在 V1 中途关页，改从 V2 打开“继续未结束的挑战”时，游戏读取会话中冻结的原始队列、像素和操作历史。结算时使用关卡稳定 ID、动物 ID 和发行修订号定位实际包含该挑战的目录。新版的开始操作读取新版已认证队列；原版的开始操作读取原版队列。两个页面同时操作仍使用原事务串行化、会话 ID 和修订号校验。已收藏动物重复通关继续保持一次收藏及首次通关记录。

这个兼容机制适用于本次完整版本提供的两个入口。跨版本续玩前应刷新此前一直打开的旧构建页面，使它加载支持双目录的客户端。后续发行要继续保留稳定 ID，并在更新实际关卡内容时递增 entry.version。

## 验证方法

```sh
node --test tests/difficulty-v2-storage.test.mjs
npm run build
npm run preview -- --port 5226 --strictPort
```

保留预览窗口，在另一个终端运行 `node scripts/difficulty-v2/browser.mjs`。脚本使用系统 Chrome，可用 `GAME_ORIGIN` 指定其他本机预览地址。执行结果写在 [browser/results.json](browser/results.json)。

浏览器验收使用临时浏览器配置。为直达第 100 关，脚本先逐关核验 V1 前 99 关的引擎证明，将验证过的 99 条通关和收藏记录写入该测试配置。随后通过真实游戏按钮操作两局终关，第一局在原版开始、切换至新版继续通关；第二局在新版开始并完成。每次实际点击后，逐项比对共享引擎给出的矩阵、队列、槽位和动态绑定进度。该测试检查原记录与库存持续存在、百关收藏恰好 100 个、重复通关幂等、切回原版仍可查看完整收藏以及普通运营目录隔离。前 99 关的预置记录单独计为测试前置条件。

[原版冻结挑战在新版恢复](browser/resume-original-finale.png) · [新版第 100 关开局](browser/v2-finale-start.png) · [新版实际通关](browser/v2-finale-win.png) · [切回原版查看共享收藏](browser/shared-collection.png)
