# 本地玩家行为记录

在正式游戏或内部玩家测试的设置中展开「测试与数据」，按「导出行为 JSON」或「导出行为 CSV」。JSON 外层包含格式标识、版本、范围、导出时间与事件数组。CSV 带 UTF-8 BOM，每行一个事件，字段 `params` 是已转义的 JSON。已有完整行为记录可从任意一个导出文件复核。

## 公共字段

| 字段 | 含义 |
| --- | --- |
| eventId | 自动事件采用随机 UUID。对可重试的业务操作，从事件类型、会话和提交标识组成唯一键。 |
| playerId | 当前浏览器、当前源地址、当前数据空间随机分配的匿名 UUID。多标签页共享该空间的同一个 ID。 |
| scope | `official` 正式游玩、`internal` 内部玩家测试、`preview` 独立编辑器试玩、`history` 历史演练。四者分别使用独立的行为数据库与匿名身份。原版与新版百关当前使用相同的正式身份。 |
| time | 事件观察时的设备 UTC 时间（ISO 8601）。导出的先后顺序是本地流水的写入顺序。 |
| sessionId / levelId / levelVersion | 对应实际挑战或独立教学尝试、稳定关卡 ID 与发行修订。首页/全局事件可为空。 |
| params | 下表列出的业务字段。没有业务参数时为空对象。 |

## 事件字典

| 事件 | 记录时机 | 参数 |
| --- | --- | --- |
| game_launch | 游戏启动并完成界面初始化，每次加载记录一次。 | — |
| game_background / game_foreground | 页面可见性改变。 | — |
| game_exit | 游戏页面被卸载，刷新也会产生一笔退出。进入往返缓存时沿用原页面会话。 | — |
| tutorial_start / tutorial_complete / tutorial_skip | 开始本课、达成本课目标、主动跳过。离开首页的推荐卡也可跳过此课。 | lesson（T01–T05） |
| level_enter | 正式或测试运营模块成功创建挑战。同一会话的恢复沿用原进入记录。 | — |
| level_retry | 新会话紧接同一关的上一局，包括失败重试、中途重开及通关重玩。 | previousSessionId |
| ball_select | 取球已合法且棋盘检查点写入成功。联合选取记录一笔。 | column、row（从 0 起），ballIds、bound |
| tool_use | 道具成功扣减，消耗流水已提交。 | tool（undo、extra、grab、net） |
| level_fail | 共享引擎确认失败且进入救援或最终失败。复活后再次失败有独立记录。 | rescueOffered、revives |
| challenge_exit | 主动退出的挑战已结算。 | started |
| revive | 救援广告奖励已提交，两个救援槽位已生效，包含启动时恢复的有效奖励。 | revives |
| level_win | 五槽基础或允许道具、救援的实际挑战已结算成功。 | usedTools、revives |
| animal_unlock | 首次成功写入一只动物的收藏。内部测试归入其独立空间；试玩和历史演练没有正式收藏。 | animalId |
| album_visit | 游戏切换到图鉴页。 | — |
| ad_start | 模拟激励广告通过校验后建立加载流水。点击被禁用的场景不会创建广告曝光。 | adId、scene、simulated=true |
| ad_complete | 广告确认完整观看，和后续奖励提交分别记录。 | 同上 |
| ad_cancel | 广告提前关闭或被取消。 | 同上 |
| ad_fail | 广告加载或播放失败。 | 同上，另有 stage（load-failed 或 play-failed） |
| energy_spend | 挑战最终失败或主动退出产生扣费流水。 | amount、reason（lost 或 exited） |
| energy_recover | 自然恢复被业务事务写入、广告/签到/图鉴奖励实际增加体力。实时倒计时更新和已满时领取均不产生恢复事件。 | amount、reason（natural、ad-energy、sign-in、milestone） |

广告场景取 energy、revive 或四种道具代号；本版本全部使用模拟适配器。每笔广告都可按 adId 对照。导出的数据没有价格、收入或付费转化字段。

## 数据存储与限制

行为记录通过独立的 IndexedDB 事务写入。本地 profile 与事件在同一写事务中取得匿名身份，事件表用唯一索引避免并发重复。游戏进度优先提交，行为记录异步写入，行为接口不阻塞操作。页面进入后台或即将卸载时，将尚未落盘的事件暂存至当前源地址的 localStorage，下次打开相同空间可按事件 ID 补写。正常关闭、刷新与存储异常分别有专项测试。浏览器强制结束、系统断电、禁用存储或配额不足仍可能造成缺失。导出会再次尝试写入待保存事件并报告存储失败。

仅保存字典中列出的字段。无需账号；没有姓名、联系方式、页面访问路径、设备指纹、地理位置或向第三方发送的请求。各范围数据库随浏览器本地数据保留。重置内测数据会同时重置内测事件和匿名身份。换设备、端口或清除浏览器存储后不能用此 ID 跨设备追踪。

## 操作样例

- [真实浏览器操作与事件计数](browser.json)
- [设置页的导出按钮](settings-export.png)
- [真实导出 JSON](sample-events.json) · [同次真实导出 CSV](sample-events.csv)

复验脚本 `node scripts/v0238/analytics-browser.mjs` 使用一次性 Chrome 配置，默认访问 5258 端口。可通过 `GAME_ORIGIN` 指定已启动的开发或生产预览。仅该浏览器上下文中的百关目录响应被替换为仓库历史六关验收样例。测试通过课堂、选球、重试、领取广告、救援、图鉴、设置与导出的实际按钮操作，校验逐类事件数量及 JSON/CSV 内容一致性。没有向真实玩家目录发布测试关卡。
