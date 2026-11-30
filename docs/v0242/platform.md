# 微信小游戏移植前的平台接口清单

此次交付物是可断网运行的 Web 游戏。下表按本版源码记录平台依赖和后续移植工作。真实微信 SDK、广告位、小游戏包及实体机适配均未接入验收。

| 能力 | 当前使用位置及职责 | 移植时如何替换 |
| --- | --- | --- |
| 共享玩法 | `packages/core`、`packages/runtime-rescue`、`game/capture-turn.mjs` 接受棋盘、队列、槽位和玩家选择，输出结算状态和事件 | 继续复用相同输入与输出，用已有五槽证明验证移植结果 |
| UI、输入与动画 | `game/game.js`、`campaign.mjs`、`tutorial.mjs`、`economy-ui.mjs` 使用 DOM、CSS、dialog、按钮事件及 Web Animations。并行捕捉从共享规则确认的像素事件取数 | 实现小游戏场景、触摸命中、模态窗口、生命周期及绘制循环；沿用引擎事件，不从动画推导消除结果 |
| Canvas 与像素显示 | 正式游戏以 DOM 画棋盘、球及飞行粒子，图鉴显示本地 PNG。Canvas 2D 像素编辑、高清图转换、文件选择与裁剪在编辑器中 | 玩家移植需重建棋盘/精灵渲染，保留颜色、像素顺序与最近邻图像。编辑器留在 PC Web 工作区 |
| IndexedDB | `packages/player-save/browser.mjs` 及 `packages/economy/store.mjs` 用事务提交挑战、库存和收藏。资源缓存和进度使用不同键 | 为 `createPlayerSave(adapter)` 实现读写、校验、快照、替换、异常中断恢复契约；为每回合经济结算实现等价原子提交，维持世代/修订号检查 |
| localStorage | 音乐、音效、震动与教学状态沿用既有偏好键，完整备份将其纳入存档。统计与内部测试使用独立作用域 | 提供按命名空间读写的小型键值存储。平台替换应能恢复中断写入，禁止把不同玩家/测试作用域合并 |
| 资源与文件加载 | `game/bundled-campaign.mjs` 的 `bundleFileSource` 接受请求函数，从静态包读取 JSON 和 PNG；`content-reader.mjs` 负责核对摘要。文件导入导出界面用 File/Blob、下载链接和对象 URL | 按同一资源布局提供字节/JSON 读取，按 SHA 验证；将备份文件选择、导出与贴图纹理创建接到宿主文件系统。资源无需业务 API |
| Web Audio、音乐、震动 | `browser-feedback.mjs` 打开 Web Audio 上下文并提供单调时钟与震动；`feedback.mjs` 控制并行吸附提示的节奏。效果音由振荡器合成，首页用音频元素播放原始 MP3 | 对接宿主音频、触觉、前后台切换和触摸后解锁播放，沿用独立开关、节流及静音规则 |
| 联网与离线启动 | 正式玩家只读随包文件；Service Worker 安装浏览器启动资源，IndexedDB 安装校验过的内容。旧在线提供者仅在可选内部构建中启用 | 以小游戏资源包、缓存和生命周期代替 Service Worker。只在广告等独立业务查询网络可用性 |
| 激励广告 | 游戏向 `createAdService(store, adapter)` 请求体力、复活或四种道具。Web 启动器注入 `createRewardedPlatform`。生产网页无广告提供方；开发服务器可注入明确标注的模拟广告 | 在小游戏入口注入 `kind:'platform'` 的适配器；加载和展示、提前关闭、失败、监听器解绑及取消由适配器实现。实际观看完成只能由平台的完成回调确认 |
| 浏览器以外的工具 | Vue 管理后台、PC 编辑器、自动求解及难度分析 Worker、PostgreSQL 和私有通关证明在各自的工程与测试入口 | 继续用现有后台导出正式内容，复核源包后再嵌入玩家发行包 |

## 广告调用约定

适配器可实现 `unavailable(scene)` 返回不可用原因，并须实现 `play({scene,rewardId,signal,onState})`。场景有 `energy`、`revive`、`undo`、`extra`、`grab`、`net`。播放器开始后调用并等待 `onState('playing')`。结束值只接受 `completed`、`closed`、`load-failed`、`play-failed`。平台结果缺失、断网、取消或失败均不得返回成功观看。

AdService 与本地事务保存唯一奖励流水。适配器不写体力、道具或救援区。正式网页即使在线也不会伪造充值或广告观看；断网时各场景可退出并继续其他游戏操作。当前埋点仍保留旧模拟广告口径，未新增真实商业归因、营收或联网传输。

[存档适配契约](save/README.md) · [包体资源测量](player-resources.md) · [断网浏览器结果](browser/result.json)
