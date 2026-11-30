# V0.25.0 逐项验收

| # | 项目 | 结果与证据 |
| ---: | --- | --- |
| 1 | 独立生产构建 | 通过，`npm run build:player`。[日志](player-build.txt) |
| 2 | 静态托管资源完整 | 通过，316 个文件逐一核对 SHA-256，解压直接可作站点根目录。[资源清单](player-resources.json) · [ZIP 校验](web-zip.json) |
| 3 | 无后端运行 | 通过，只提供静态文件，零 API 请求。[记录](offline/result.json) |
| 4 | 无数据库运行 | 通过，玩家端仅使用浏览器本地存储，离线后停止静态服务仍可玩。[记录](offline/result.json) |
| 5 | 100 个正式关卡 | 通过，校验关卡、动物、次序、公开资源及原图。[逐关报告](hundred.json) |
| 6 | 五槽无道具通关证明 | 100/100 通关，另对网页专用运行代码逐步对照完整引擎。[重放](hundred.json) · [网页规则对照](web-rules.json) |
| 7 | 教学 | 通过，断网操作完成 T01 至 T05，测试配置可关闭。[记录](offline/result.json) |
| 8 | 多球吸附 | 通过，实测五球、救援区并行与正式关卡像素唯一性。[移动回归](mobile/results.json) · [正式游戏](offline/result.json) |
| 9 | 移除等待字样 | 通过，检查普通槽位和救援槽位及伪元素。[结果](mobile/results.json) |
| 10 | 手机竖屏 | 六种尺寸桌面触控模拟通过；实体机待验。[设备矩阵](browser-testing.md) |
| 11 | 触控及连续点击 | 实际浏览器模拟触控通过，含五球连点；实体手感待验。[结果](mobile/results.json) |
| 12 | 存档刷新恢复 | 通过，同一挑战、队列、设置、签到和库存可恢复。[存档结果](save/browser.json) |
| 13 | 版本更新保留存档 | 通过，实测升级与回退，核对挑战会话与棋盘。[更新记录](update.json) |
| 14 | 缓存后离线运行 | 通过，断网重开、八次正式通关及教学。[记录](offline/result.json) |
| 15 | 离线广告异常 | 通过，失效不发奖励，玩家仍可游玩，模拟广告仅在内测显式可用。[离线操作](offline/result.json) · [自动化](game.txt) |
| 16 | 动物图鉴解锁 | 通过，八个稳定动物 ID 写入本地收藏，分类奖励可领。[记录](offline/result.json) |
| 17 | 体力及道具 | 通过，实际用道具和主动退出分别扣除相应库存和体力。[记录](offline/result.json) |
| 18 | 玩家测试模式 | 通过，正式初始只开首关，内测可选择第 100 关并调整四个开关。[记录](browser/chrome/result.json) |
| 19 | 测试档隔离 | 通过，读取正式档快照、重置独立测试档、比较前后正式记录，反馈亦分开。[记录](browser/msedge/result.json) |
| 20 | 行为 JSON / CSV 导出 | 通过，两种浏览器均实际下载文件，含匿名 ID、版本、会话与错误分类。[JSON 样本](browser/chrome/qa-events.json) · [CSV 样本](browser/chrome/qa-events.csv) |
| 21 | 多玩家离线汇总 | 通过，合并两组自动化身份的四份重叠导出，另用独立夹具验证分母、去重与冲突检测。[合并输出](automated-cohort.json) · [测试](test-merge.txt) |
| 22 | 反馈保存与导出 | 通过，表单保存后刷新复读，下载 JSON 并确认数据空间。[自动化填写样本](browser/chrome/qa-feedback.json) |
| 23 | 分享 | 实测复制及缺少系统分享能力时的按钮降级；原生调用和取消通过接口测试。手机系统面板、收件人端待验。[范围](browser-testing.md) |
| 24 | 玩家包剥离答案 | 通过，100 个公开 JSON 无通关证明，构建审计未发现完整求解接口、历史关卡、编辑器、后台或分析工具。[资源](player-resources.json) · [规则检查](web-rules.json) |
| 25 | 原有测试 | 全数保留并通过。[基线与本次计数](regression.md) |
| 26 | 静态部署与离线专项 | 通过，相对路径、根目录和子目录、资源不完整、更新失败回退和离线重开均有实测。[降级测试](limited-cache.json) · [更新](update.json) |
| 27 | 浏览器端到端记录 | 已提供，Windows Chrome 和 Edge，附实际界面截图。[记录](browser-testing.md) |
| 28 | 加载及体积报告 | 已提供，冷启动各三次，记录网络条件、机器、浏览器及响应体字节。[性能报告](performance.md) |
| 29 | 部署操作说明 | 已提供，覆盖根路径、子目录、HTTPS、缓存和回滚。公网部署待账号授权。[说明](deployment.md) |
| 30 | 39 个受保护文件 | 全部与原 SHA-256 一致。[逐文件记录](protected.json) |

**待策划验收**　实体设备兼容、系统分享面板、真实网络加载和真实玩家体验尚无实测结论。自动化浏览器样本仅用于验证导出及分析流程。
