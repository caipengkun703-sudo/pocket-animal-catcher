# V0.24.2 验收结果

2026-11-30，Windows 本机 Chrome 158、Node 24、真实 PostgreSQL 和本机 Linux Docker。默认发行路径为 `/play/`。基线为 V0.24.1 的 Git 提交 `f9e3988d6ca77f6eca5aac4774aef8f2ce3b49f3`。下表区分浏览器操作、引擎重放和自动化断言。

| # | 结果 | 实际验证 |
| ---: | --- | --- |
| 1 | 通过 | 停止业务后端容器，冷启动只挂载生产静态文件的游戏。独立 Docker 栈只有一个健康的玩家容器。[停止记录](final/docker-offline.txt) · [独立栈](final/standalone-docker.json) |
| 2 | 通过 | PostgreSQL 容器同样处于停止状态。独立栈未提供数据库环境文件，100 个关卡与 500 张 PNG 仍可经静态 HTTP 读取。[Docker 实测](final/standalone-docker.json) |
| 3 | 通过 | 新 Chrome 上下文完成安装后断网，随后关闭静态文件服务。刷新、进关、再次刷新并恢复同一挑战均成功。[断网操作](browser/result.json) |
| 4 | 通过 | 100 个稳定关卡 ID、排序、动物关联和版本逐关核对。将生产关卡扣除开发证明后的内容与原文件深比较，像素、六色、队列、容量及绑定一致。[逐关核对](final/100-proofs.json) |
| 5 | 通过 | 实际用共享引擎复演全部 100 条原五槽无道具通关路径，复核原 V2 分析并重现 40 万次策略试验。[逐关证明](final/100-proofs.json) · [独立回归](final/hundred.txt) |
| 6 | 通过 | 断网实玩第 4 关时观测到两颗球同时吸附，4 条像素轨迹同时存在，重复像素数为 0。教学 T04 也记录了多球并行。[浏览器记录](browser/result.json) |
| 7 | 通过 | 浏览器在每次选球后检查普通区及救援区文字；教学 T05 实际将两颗球移入救援区后再次检查，两区均无等待字样。[浏览器脚本](../../scripts/v0242/offline-browser.mjs) · [自动化](final/game-current.txt) |
| 8 | 通过 | 在断网的真实玩家界面依次通关前八关，每关检查稳定关卡 ID 的完成记录及对应动物 ID 的首次收藏。[首次捕捉截图](browser/03-offline-first-capture.png) |
| 9 | 通过 | 第六关实际消耗一个撤销道具，主动退出使体力从 5 变 4。八条通关路径均以五槽无道具、零复活完成。恢复计时与幂等结算由原运营测试复核。[实测](browser/result.json) · [自动化](final/game-current.txt) |
| 10 | 通过 | 断网签到一次后同日按钮禁用。按实际通关取得五种森林动物，领取一次里程碑，库存增加一个撤销，奖励显示已领取。[图鉴奖励截图](browser/04-collection-reward.png) |
| 11 | 通过 | 正式挑战选球后刷新，恢复相同会话 ID、棋盘、队列、槽位；设置及教学也从本地读取。[断网实测](browser/result.json) |
| 12 | 通过 | 从设置真实下载、导入备份并刷新。损坏专项保留异常原值，通过确认恢复上一个快照，还验证旧格式迁移及并发保护。[存档报告与截图](save/README.md) |
| 13 | 通过 | Chrome 的 navigator.onLine 为 false，体力和道具入口均提示无网络；玩家关闭背包继续通关。广告场景的不可用、播放中断网及取消均有状态断言。[截图](browser/02-offline-ad.png) · [专项测试](../../tests/offline-ads.test.mjs) |
| 14 | 通过 | 未确认播放、提前关闭、断网及迟到回调均不发奖。对成功流水重复认领只增加一份库存。[广告测试](../../tests/offline-ads.test.mjs) |
| 15 | 通过 | 五个教学场景通过，正式库存、体力、会话及收藏前后一致。另在同源编辑器真正进入草稿试玩、用道具并三步通关，正式存档逐字段相同。[教学](browser/result.json) · [编辑器隔离实测](editor-isolation/README.md) |
| 16 | 通过 | Windows Chrome 访问 Docker 中独立管理后台，操作历史与当前发布。服务器源代码及数据库迁移和 V0.24.1 正式 ZIP 逐字节一致。[管理端记录](resources/admin-export.json) · [源码核对](final/source-comparison.json) |
| 17 | 通过 | 后台分别导出 R1 的 100 关、R2 的 99 关。R1 的 602 个成员与单机构建相同。实测从导出 ZIP 为玩家提供所有内容，首次选球使队列 62→61。[导出截图与流程](resources/README.md) · [真实消费结果](resources/export-consumed.json) |
| 18 | 通过 | 实测玩家包 613 个文件、2,085,117 字节。模块和文件审计排除编辑器、旧关卡、报告、内部证明、独立分析工作区和后台资产。[体积分项](player-resources.md) |
| 19 | 通过 | V0.24.1 实际执行 803 + 16 + 22 项。本版执行 830 + 16 + 22 项，合计 868 项通过，零跳过；原测试文件逐一与基线 ZIP 比较。[基线](baseline/) · [完整测试](final/game-current.txt) · [后端](final/api.txt) · [数据库](final/database.txt) |
| 20 | 通过 | 新增 27 项 Node 专项，包括单机内容 10、存档 10、导出 4 及广告 3。浏览器验收额外单列。[完整记录](final/game-current.txt) |
| 21 | 通过 | 构建本地游戏/编辑器、单机玩家、管理后台和 API；可选在线玩家也实际编译。Linux Docker 与 Windows 玩家产物 613/613 文件逐字节一致。[玩家构建](final/player-build.txt) · [跨平台 SHA](final/standalone-cross-build.json) |
| 22 | 通过 | Windows Chrome 真正切换为离线并关闭静态服务器后完成五课、八关、跨刷新续局、道具使用、领奖及音频检查，后台/外部请求与页面异常均为零。[完整原始记录](browser/result.json) |

浏览器音频证据是本地 30 秒 MP3 的播放时钟实际推进，以及原生 Web Audio 振荡器的创建记录。此项覆盖播放器与音效代码路径，未做实体扬声器听测。网页离线以启动资源及完整内容安装成功为前提。本次未进行微信客户端或实体手机验收。
