# V1.1.0 RC1 · 微信好友排行榜的平台配置

## 当前账号状态

2026 年 12 月 11 日，策划确认已经在公众平台选择联网，小程序尚未备案。此前单机模式的隐私页面截图属于变更前记录。本次尚未取得网络类型审核生效回执、现行「微信朋友关系」隐私指引详情、两个真实好友账号的成绩回执。开发者工具的编译和预览权限不能证明上述事项已完成。

正式渠道保持关闭。双账号验收使用独立的微信预览构建。只有自愿参与且通过平台所需授权的玩家才能同步成绩；平台拒绝时保留错误状态，仍可返回单机游戏。开发端不能代替管理员修改平台备案和隐私指引。

## 后台办理与只读核对

1. 在「版本管理 → 网络类型设置」确认当前选择为联网，并留存平台显示的实际生效状态。根据「账号设置 → 小程序备案」提示办理适用备案，记录小游戏备案与小程序备案各自的结果。
2. 在「设置 → 服务内容声明 → 用户隐私保护指引」核对生效版是否披露“微信朋友关系”，以及好友收藏成绩排行的处理目的。选择联网后，旧的单机隐私承诺是否已更新，以本账号显示的详情为准。
3. 在同页「隐私授权弹窗」核对实际采用的授权模式；若拟启用微信内置弹窗，请先阅读微信对该设置的说明。用户在排行榜内主动参与时，客户端检查隐私同意及微信朋友关系权限。拒绝或取消后可返回游戏。
4. 策划可在「成员管理」核对两位测试账号的预览权限。使用两个互为好友且均玩过本作的微信账号，优先选一台 iPhone、一台安卓。新加好友短时间内可能还未出现在平台返回列表中。

[微信小游戏备案指引](https://developers.weixin.qq.com/minigame/introduction/guide/nrjs.html) · [微信小游戏隐私合规开发指南](https://developers.weixin.qq.com/minigame/introduction/guide/privacy.html) · [隐私授权接口](https://developers.weixin.qq.com/minigame/dev/api/open-api/privacy/wx.requirePrivacyAuthorize.html)

## 声明的数据和用途

| 信息和用途 | 实际处理范围 |
|---|---|
| 微信朋友关系及同玩好友的昵称、头像、平台标识、收藏成绩 | 开放数据域读取微信允许返回的记录，用于显示好友排名、头像和昵称，识别本人的排名行。好友记录和身份仅在开放数据域处理。 |
| 玩家本人的正式动物收藏数量 | 本地解锁集合与正式动物目录取交集并去重，向微信托管一个整数 0–125，键为 `animal_collection_count_v1`。用于跨次进入时显示收藏成绩。 |
| 玩家主动邀请好友 | 分享卡片使用本人真实本地收藏数、游戏 Logo 及赤狐品牌图。玩家在微信原生界面决定转发对象，分享结果不产生奖励。 |

后台如需填写朋友关系用途，可参考「玩家自愿参加好友收藏排行榜后，用于展示同玩好友的昵称、头像、收藏数量及并列排名，并标识玩家本人的名次」。请管理员核对完整生效指引，其他已存在的广告等数据处理仍沿用本作已审定的配置。

好友身份、头像地址和列表不进入主域存档、埋点、分享图片或自建服务。本地通关记录、125 种动物收藏详情、体力、广告、库存均不随成绩上传。授权后才使用微信托管能力；托管成绩不用于修复存档或解锁动物。若同一账号在两台设备同时更新，微信公开 KV 接口没有原子取最大值操作，“先读后写”只能阻止已观察到的旧分覆盖。

[关系链数据](https://developers.weixin.qq.com/minigame/dev/guide/open-ability/open-data.html) · [好友托管数据](https://developers.weixin.qq.com/minigame/dev/api/open-api/data/wx.getFriendCloudStorage.html) · [开放数据域隔离](https://developers.weixin.qq.com/minigame/dev/guide/open-ability/opendata/basic.html) · [微信主动分享](https://developers.weixin.qq.com/minigame/dev/api/share/wx.shareAppMessage.html)

## RC1 的实际接口与存储

| 位置 | 调用 | 用途 |
|---|---|---|
| 主域 | `wx.getAccountInfoSync` | 读取小程序环境标记。独立验收包只在开发或体验环境展示入口。 |
| 主域 | `wx.getPrivacySetting`、`wx.requirePrivacyAuthorize`、`wx.getSetting`、`wx.authorize` | 先核对隐私同意，再核对 `scope.WxFriendInteraction`。玩家主动点击后才请求授权；回到前台只重新核对。 |
| 主域 | `wx.getNetworkType`、`wx.onNetworkStatusChange`、`wx.offNetworkStatusChange` | 判断断网、恢复后重试，释放不再需要的监听。 |
| 主域 → 开放域 | `wx.getOpenDataContext`、`postMessage`、开放域 `wx.onMessage` | 下发显示、滚动、尺寸、暂停或本人待同步成绩。共享画布由主域直接绘至主屏。 |
| 开放域 | `wx.getSharedCanvas`、`wx.getUserCloudStorage`、`wx.setUserCloudStorage` | 在微信开放域中先读本人最高值，有新成绩时只写一个整数。主域不接收好友数据或成绩回执。 |
| 开放域 | `wx.getFriendCloudStorage`、`wx.getUserInfo({openIdList:['selfOpenId']})`、`wx.createImage` | 读取平台允许返回的同玩好友记录，标识本人，按需加载微信头像。未取得本人标识时不根据昵称猜测名次。 |
| 主域 | `wx.shareAppMessage` | 仅响应「邀请好友挑战」触摸操作。无后台分享、收件人绑定或分享奖励。 |
| 本地 | 复用现有微信本地存储适配器 | 独立键 `animal-catcher.wechat.friend-ranking.v1` 保存已参与标记和最近的本机待同步数量；重启时从正式收藏重新计算。原游戏存档结构保持原样。 |

## 构建与回滚

- 执行 `node wechat-minigame/build.mjs --friend-ranking-review` 生成 `wechat-minigame/dist-friend-ranking-review`。带二维码的预览只用于开发／体验环境。微信拒绝时用实际错误定位隐私配置、账号资格或设备能力。
- 执行 `node wechat-minigame/build.mjs` 生成默认包 `wechat-minigame/dist`。`wechat-minigame/ranking-release.json` 中的生产审批标记为 false，因此该包无排行榜入口、开放域、分享卡片和成绩调用。
- 后续若审批完成，须先记录备案及隐私生效材料、两端双账号结果，再由策划决定是否单独调整生产开关。RC1 本次没有上传为线上版本。
- 需要恢复已验收版本时，使用已归档的稳定构建或在独立目录检出 `v1.0.1`。社交功能的独立本地键不会改变旧版读档；无需删除存档。旧版的原始构建清单、源码备份和 Git 历史可用于逐文件复核。
