# 正式玩家与编辑器独立试玩的同源隔离实测

本次使用 Windows Chrome 的临时浏览器档案。Vite 在同一源提供 /editor/ 和 /game/ 开发入口，并将 /play/ 转到本地的正式玩家生产构建。

1. 在 /play/ 使用实际界面签到、修改音效，按首关证明依次点击 62 次，首次通关并获得动物收藏。开始下一关，实际消耗一个增加槽位道具，保留当前挑战。读取此浏览器档案的正式玩家、运营及偏好快照。
2. 在同源 /editor/ 上传既有验收关卡 `examples/v0236-acceptance/level-1.json`。编辑器将其作为独立草稿导入。点击编辑器的试玩按钮，浏览器实际打开了带开局资料的 /game/?preview=1 标签页。加入已有的 diagnostics 查询参数观察状态，在试玩首页点击开始，使用一次临时增加槽位道具，按三次实际选球操作通关。
3. 比对试玩前后的完整正式 player/current、economy/current 及官方教学与音乐、音效、震动四项本机偏好。所有字段与三个 SHA-256 均相同，正式玩家仍有原来的收藏、两份正式挑战会话、原来的活动会话 ID 和两个增加槽位道具。试玩 session ID 未写入正式档。未请求后端 API，未出现页面脚本异常。

[原始结果与摘要](browser.json) · [导入草稿截图](01-editor-draft.png) · [独立试玩通关截图](02-preview-won.png)

在项目根目录运行 `npm run player:build`，再运行 `node scripts/v0242/editor-preview-isolation.mjs`。脚本将自行启动、关闭本地服务并使用专用临时浏览器档案。可用 `BROWSER_EXECUTABLE` 指定 Chrome，或用 `ISOLATION_REPORT_DIR` 另存结果。