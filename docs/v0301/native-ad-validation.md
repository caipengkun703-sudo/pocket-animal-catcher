# 微信激励视频接口复核

本轮沿用 V0.27.0 的共享 AdService。微信适配器负责播放及获取平台回调，业务资产和奖励流水继续由同一个本地存档事务维护。

## 实际发现

1. 微信基础库从 3.7.7 起会在 1004 无填充时默认提供分享页。此时 SDK 可报告加载成功，用户完成分享也可能得到完成信号。新版本创建广告时显式传入 `disableFallbackSharePage: true`。若 SDK 的加载回调仍带有 `useFallbackSharePage: true`，当前请求按无填充结束。2.8.0 至 3.7.6 继续使用多实例模式。[官方指南](https://developers.weixin.qq.com/minigame/dev/guide/open-ability/ad/rewarded-video-ad.html) · [创建参数和最低基础库](https://developers.weixin.qq.com/minigame/dev/api/ad/wx.createRewardedVideoAd.html)
2. 四种道具共用一个广告位。复现中，上个请求已销毁实例的迟到错误回调仍能改变下一次请求的提示。现以请求闭包和实例为单位处理事件，终态后到达的关闭、错误和加载回调均被丢弃。SDK 清除监听器中途抛错，也会继续执行其余清理和实例销毁。[移除关闭监听](https://developers.weixin.qq.com/minigame/dev/api/ad/RewardedVideoAd.offClose.html) · [销毁接口](https://developers.weixin.qq.com/minigame/dev/api/ad/RewardedVideoAd.destroy.html)
3. 玩家主动选择才调用 `show()`。须同时取得成功展示以及 `onClose({isEnded:true})` 才会确认完整观看；提前关闭、缺少参数及异常类型均保持未完成。展示尚未完成时收到关闭回调，须等待展示结果。广告加载、拉起各自有超时回退。系统前后台通知不能代替完成回调。[显示接口](https://developers.weixin.qq.com/minigame/dev/api/ad/RewardedVideoAd.show.html) · [关闭回调](https://developers.weixin.qq.com/minigame/dev/api/ad/RewardedVideoAd.onClose.html)
4. 根据当前请求区分加载、拉起、播放中三个错误阶段，单次 SDK 错误回调和 Promise 失败可以去重。1004 表示无合适广告，1000 表示后端调用失败。只有显式的网络错误才归入网络分类。统计保存分类及数值错误码。[官方错误代码](https://developers.weixin.qq.com/minigame/dev/api/ad/RewardedVideoAd.onError.html)

## 实际执行结果

在 Stage2 完整工程的同一 Windows 环境，用受控 SDK 替身向适配器交付真实接口形状的事件。新增测试先在改动前执行 8 项，其中 7 项未通过；这些测试包括新增统计契约和资源回收要求。修复后运行新增 10 项及原有 18 项，共 28 项通过，失败、取消及跳过均为 0。另通过微信 TypeScript 类型检查。测试仅使用内存中的事件替身，没有真实广告播放、点击或收益。

- 两个终态事件、六种奖励场景、持久化恢复、取消后迟到完成、同一广告位的跨场景通知。
- 无填充分享页、展示异常、创建异常、带或不带网络信息的 SDK 错误、超时和销毁异常。
- 测试通过布尔假、缺失值、非布尔真、早于展示的关闭回调判断是否允许发奖。
- 当设备实际基础库低于 2.8.0、缺少激励视频能力或场景缺少配置时，显示不可用提示，普通玩法可继续。

[变更前定向验证](native-commercial-before.log) · [最终 28 项执行记录](native-ad-tests.log) · [官方文档访问与内容摘要校验码](official-ad-api.json)
