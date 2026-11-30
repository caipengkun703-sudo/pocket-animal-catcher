# 动物捕捉器 V0.25.0 网页测试版

策划可以直接上传 `distribution/animal-catcher-v0250-player-web.zip`，也可以先解压并用静态 HTTP 服务本机试玩。普通链接按正式顺序挑战；「设置 → 测试与数据 → 进入内部玩家测试」可进入独立存档，任选关卡、切换教学和体力限制、体验测试广告。完整工程保留编辑器、后台、历史素材与开发用证明。

| 用途 | 文件 |
| --- | --- |
| Windows 本机试玩、静态托管、版本升级和回滚 | [部署手册](deployment.md) |
| 组织真实玩家测试、收集反馈、汇总匿名行为 | [试玩说明](player-test.md) · [反馈模板](feedback-template.json) · [汇总脚本](../../scripts/v0250/merge.py) |
| 逐项审核 | [30 项验收](acceptance.md) · [自动化、生产构建和百关](regression.md) |
| 查看断网、移动浏览器和更新范围 | [浏览器报告](browser-testing.md) |
| 查看字节数和首次可操作时间 | [加载与资源测量](performance.md) |
| 核对交付范围及后续验证 | [已知限制](known-issues.md) |

从研发工程启动，运行 `npm ci`、`npm run build:player`、`npm run play`。研发联调仍可用 `npm run dev`。普通网页版的提示标出一个当前合法选取；捕捉网与动态绑定使用原规则的可行性判断。标准解答、关卡制作和完整路径求解留在研发工程。

百关复验命令为 `node scripts/v0242/verify-hundred.mjs`。网页规则比对为 `node scripts/v0250/verify-web-rules.mjs`。在安装 Windows Chrome、Edge 和 Git for Windows 的测试机上，可执行 `node scripts/v0250/web-browser.mjs chrome`、`node scripts/v0250/web-browser.mjs msedge`、`npm run verify:offline`。多数浏览器脚本使用独立临时测试档。V0.25.0 的报告路径见脚本；如重复运行历史离线脚本，请将 `OFFLINE_REPORT_DIR` 指向新的结果目录。
