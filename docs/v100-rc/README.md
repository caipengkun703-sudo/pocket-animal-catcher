# 口袋动物捕捉 V1.0.0 RC

候选版基于 V0.30.1 提交 `3c647e9`，源码分支为 `release/v1.0.0-rc`，交付标签为 `v1.0.0-rc.1`。平台版本号填写 `1.0.0`。本次实际执行到开发者工具编译及微信签发开发预览码，策划可使用该候选包完成最终设备及账号核查。

## 打开与试玩

- 开发机正式上传目录为 `C:\Users\10651\.codex\worktrees\v100-rc\pocket-animal-catcher\wechat-minigame\dist`。解压全工程后，可将其中的 `wechat-minigame/dist` 原样导入微信开发者工具。[本次微信预览码](wechat-preview.jpg)
- 全工程内的 `release/pocket-animal-catcher-v100-wechat-production.zip` 可单独解压导入。保留的 `release/wechat-development-test.zip` 使用独立测试存档与模拟广告，不作为上传目录。请核对 `release/manifest.json` 中记录的正式包哈希。
- `release/source-history.bundle` 包含当前分支、版本标签及 Git 历史，另附 `git-history.txt` 和 `changed-files.txt`。在另一个空目录执行 `git clone --branch release/v1.0.0-rc <source-history.bundle路径> pocket-animal-catcher` 可恢复可提交的工作副本。

## 道具广告交互

有库存时直接使用。没有库存时，合法道具显示视频图标和“看视频”。点击后从战斗画面发起激励视频请求。完整观看后先把奖励记入原存档，再按点击时的挑战 ID、局面及当前条件执行。撤回恢复上一步；扩槽当场出现紫色第六槽；随手拿进入选球模式；捕捉网执行原消除规则。若已换局、游戏状态变化或暂时不能使用，保留获得的机会。提前关闭、无填充、播放失败均不会发奖。体力、救援以及练习关维持原有入口和规则。[四段操作录屏和前后画面](interaction/README.md) · [原生奖励、音频与存档结果](operations/README.md)

iPhone 实测第 9 关加槽可一次点击播放视频，返回后有声音，画面显示 0/6，即本局有六个可用槽位。其他真机结果按已收到的证据逐项记录。[手机实测与原图](真机记录.md)

## 交付材料

- [38 项验收结果](38项验收.md) · [已知问题及剩余上线条件](已知问题.md)
- [全量与微信测试、125 关验证、旧版存档](回归与测试说明.md) · [主包、分包、启动与 50 局稳定性](资源及性能.md)
- [正式游戏截图](screenshots/README.md) · [更新说明、小游戏简介、玩法及审核操作](platform/发布材料与审核操作.md)
- [平台合规检查](platform/平台合规检查.md) · [隐私数据使用清单](platform/隐私数据使用清单.md) · [广告位配置清单](platform/广告位配置.md)
- [紧急修复及回滚](platform/回滚与紧急修复.md) · [实际离线降级演练](platform/rollback-offline.json)
