# 口袋动物捕捉 V0.28.0 体验版验收

2026-12-04 在 Windows 研发机执行。基线提交为 `43ebc9d`。正式构建目录为 `D:\AnimalCatcher\v0263.1-ui\wechat-minigame\dist`。ZIP 解压后导入 `wechat-dist`。开发测试包单独位于 `wechat-dist-test`。

## 微信平台交付状态

微信开发者工具已将正式构建作为开发版本 `0.28.0` 上传成功。上传回执与正式预览回执均记录主包 1,792,134 字节、全部 24,545,207 字节（主包及八个素材分包）。正式包与测试包已分别取得开发者工具编译预览回执。公众平台当前管理页面限制自动操作；归档时尚未取得平台显示“体验版 0.28.0”的确认。管理员可在版本管理的开发版本列表选中本次版本，执行“选为体验版”，核对版本号后向已获授权的体验成员提供平台体验码。交付包中的 preview 图片是开发者工具临时预览码。有权限的账号和版本管理界面是长期体验码的来源。本次未提交审核。

## 实际执行结果

| 范围 | 结果 | 可核对证据 |
| --- | --- | --- |
| V0.27.0 基线 | 全量 1,133 项，广告子集 18 项，百关证明 100/100，39 个受保护文件通过。重新构建并预览正式包，原交付测试包按 SHA-256 对照后重新编译预览 | ../baseline |
| V0.28.0 自动化 | 全量 1,137 项通过，失败、跳过、取消均为 0。4 项新增测试覆盖前台计时、写入恢复、首次观察与重玩统计以及匿名导出 | tests.log、trial-tests.log |
| 微信、网页与编辑器构建 | 微信正式、开发两种构建均通过；重新执行 Vue 类型检查和 Vite 生产构建 | wechat-build.log、wechat-test-build.log、preview*.log、web-build.log |
| 体力与存档 | 30 项专项通过；另在 Windows Chrome 的微信接口测试环境中操作第 6 关，两次最终失败各扣一次，回首页重新加载后维持 3 点 | energy.log、ui/after/wechat-390.json、体力与设备.md |
| 五槽无道具通关 | 100 个关卡逐一校验、重放。4,698 次操作，54,184 个像素，重复吸附为 0；动物解锁与关卡对应 | campaign-replay.json |
| 斜对角绑定 | 固定种子 10,000 局全部完成检查，零违规。记录 5,059 次绑定联合选取、7,318 次合法激活后补位变横向 | visibility-audit.json、visibility-games.ndjson |
| 并行吸附 | 百关路径中 1,845 步有并行吸附，442 步同色并行；重放动画核对 54,184 条像素轨迹 | hundred-timelines.json、motion.log |
| 满槽与救援 | 正式网页和小游戏正式构建的五槽、六槽满载点击均被拦截；动画释放后新点击可选。开发测试包复验救援区和普通区并行、救援后首次通关 | browser/results.json、comparison/wechat-development/rescue-record.json |
| 四种道具 | 实际操作正式构建并录屏；覆盖撤回、增加槽位、随手拿、捕捉网 | comparison/wechat/four-tools.mp4、tools-record.json（同目录） |
| UI 与音频 | 在等效 390 像素宽度实测首页三按钮位置、最终失败双按钮及居中布局；检查退役入口和品牌。前后台切换及独立音效设置经过浏览器音频播放检查 | ui/after、brand-and-assets.json、audio/player-playback.json |
| 导出 | 用正式 game.js 的离线浏览器测试宿主点设置导出，重载后再次导出，核对启动次数、退出记录、玩家收藏和资产 | trial-export.json、trial-export-settings.png |
| 广告 | 18 项专项通过；正式包未配置广告位，实际点击显示无可用视频，无奖励，能继续选球。开发包验证中途关闭、失败、重复回调及重启后机会保留 | ads.log、unconfigured-video.json、item-offer/report.json、广告与包体.md |
| 玩家资源及安全 | 核对正式文件清单、百关源数据指纹、200 张图鉴立绘及剪影、18 个音频、发布主包及分包，39 个受保护文件一致 | package-sizes.json、brand-and-assets.json、protected.log、upload-receipt.json |

以上 18 项、30 项和新增 4 项均属于全量自动化的子集。独立浏览器操作、平台编译及百关重放另外记录。成功编译仅证明工具链通过，不计作真机试玩。

## 修改与复现

正式玩家可从设置主动复制本地匿名测试记录。启动、前后台、客户端异常及广告沿用 AnalyticsService。挑战结果、重试、道具、救援及新收藏来自现有持久化账本。单独记录体验版本启动次数与前台时间，每 30 秒及切到后台时保存。读取损坏的计时条目时保留它，异常时玩家仍可以挑战。体验统计与正式存档分键保存。版本号及设置中的导出入口已更新。

在工程根目录安装锁定依赖后，执行 `npm test`、`npm run verify:protected`、`npm run build`、`npm run build:wechat` 及 `npm run build:wechat:test`。本机正式 AppID 配置继续沿用原工程；解压后的可运行构建已带项目配置。使用 `node wechat-minigame/tests/campaign-replay.mjs` 复验百关，`node wechat-minigame/tests/visibility-audit.mjs --diagonal` 执行 10,000 局绑定检查。浏览器导出实操脚本为 `wechat-minigame/tests/trial-export.mjs`。复跑验收可将环境变量 AC_QA_OUTPUT 设为新建的工程内相对目录，以保留本次记录。Git 完整记录位于 ZIP 的 git-history/log.txt。

## 当前待验

iOS 第 6 关扣减已有策划确认。V0.28.0 失败后立即关闭并重启的 iOS、安卓及电脑微信实际读数均待补录。真实广告暂无广告位，iOS、安卓广告播放与收益待验证。暂无本版本真实玩家样本。试玩说明、采集边界及体力复验记录格式见同目录的《玩家体验说明》和《体力与设备》。