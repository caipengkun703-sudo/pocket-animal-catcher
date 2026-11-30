# V0.24.1 验收记录

2026-11-30，在 Windows 开发机、真实 PostgreSQL 及本机 Linux Docker 容器执行。表中编号对应本次任务。API 用例、浏览器记录和容器日志分别保留，同一用例重复执行仅计一次。

| # | 结果 | 实际检验 |
| ---: | --- | --- |
| 1 | 通过 | 首次导入 100 个原稳定关卡 ID，数据库首版逐关与源内容一致。[初始导入](docker/first-seed.txt) |
| 2 | 通过 | 100 个动物 ID、4 个分类、500 张素材得到核对。[数据复核](docker/100-proofs.json) |
| 3 | 通过 | 同一初始化任务重跑返回 initialized=false，数量不变；容器重建后原指针、编辑版本均保留。[重复导入](docker/reseed.txt) |
| 4 | 通过 | 管理后台显示真实 100 关，并逐格检查列表缩略图与源棋盘。[后台实测](admin/docker/result.json) |
| 5 | 通过 | 实测名称、稳定 ID、图鉴编号、分类、难度与发布状态筛选。[操作记录](admin/README.md) |
| 6 | 通过 | 单个、批量两条导入成功。批次后项失败时首项也未写入。[后台实测](admin/docker/result.json) |
| 7 | 通过 | 容量错误、动物停用及素材损坏等情形均拦截；记录具体失效关卡或素材。[数据库接口测试](final/api-postgres.txt) |
| 8 | 通过 | 过期指纹经真实接口返回 422 及关卡 ID；单靠 solved 标志也不能通过。[后台实测](admin/docker/result.json) |
| 9 | 通过 | 服务端读取数据库 R1 数据，用共享引擎重复执行 100 条五槽无道具真实路径。[逐关证明](docker/100-proofs.json) |
| 10 | 通过 | 通过界面重排工作目录并发布后，玩家清单顺序更新；稳定 ID 保留。[玩家实测](player/browser.json) |
| 11 | 通过 | 界面切换关卡启停，发布 99 关目录，随后恢复。[发布记录](admin/docker/result.json) |
| 12 | 通过 | 同一 ID 再导入、改名、恢复历史内容均递增工作版本。[版本测试](final/api-postgres.txt) |
| 13 | 通过 | 老版本仍可查询和导出，历史内容在 Docker 重建后与此前相同。[卷校验](docker/volume-restart.json) |
| 14 | 通过 | 发布清单、关卡版本映射、素材成员、审计与活动指针在同一事务更新；并发旧修订提交被拦截。[数据库接口测试](final/api-postgres.txt) |
| 15 | 通过 | 通过 UI 使启用关卡关联停用动物触发验证错误，线上指针保持原值。损坏素材也被独立测试覆盖。[后台实测](admin/docker/result.json) |
| 16 | 通过 | R2 回滚至 R1 后清单逐字段一致，R2 和操作审计均保留。[回滚实测](admin/docker/result.json) |
| 17 | 通过 | 用编号和分类查询动物，编辑介绍、启停，检查关联关卡及资料历史。[动物管理](admin/README.md) |
| 18 | 通过 | 上传重新编码的 PNG 得到新摘要；新图在 R2 可读并在容器重建后保持逐字节相同。[卷校验](docker/volume-restart.json) |
| 19 | 通过 | 解码失败、超限输入及非法寻址被拒绝；原素材仍可读。[单元测试](final/api-tests.txt) · [数据库接口测试](final/api-postgres.txt) |
| 20 | 通过 | 玩家站点匿名获取并校验 100 关、500 个资源，实际开启关卡。[匿名复验](docker/anonymous-final.json) |
| 21 | 通过 | 新挑战检测到 R4 并使用其版本和顺序。[玩家实测](player/browser.json) |
| 22 | 通过 | Chrome 全部断网后可刷新并开局，空缓存显示重连入口。部分下载或完整性错误不会安装混合版本。[离线实测](player/browser.json) · [自动化](final/game-tests.txt) |
| 23 | 通过 | R1 已操作一步时发布 R4，运行状态摘要一致；刷新后继续原会话并以 62 步通关。[挑战隔离](player/browser.json) |
| 24 | 通过 | 首次动物收藏及旧通关记录在目录重排后的新版本保留。[挑战隔离](player/browser.json) |
| 25 | 通过 | 未登录管理请求 401，只读用户写入和读取私有证明 403，写操作校验 CSRF。[权限实测](admin/docker/result.json) |
| 26 | 通过 | 匿名逐关比对公开字段，全部剔除内部证明；玩家网关拦截管理端、内部包和编辑器路径。[公开投影](docker/anonymous-final.json) |
| 27 | 通过 | 强制重建 6 个容器后逐表、逐文件及逐发布比对，28 张表、501 个 PNG、R1 至 R4 完整。[卷校验](docker/volume-restart.json) |
| 28 | 通过 | 浏览器阻断 API、跨源和 WebSocket 后，本地关卡可选球，编辑器可保存、刷新恢复草稿。[离线模式](final/offline.json) |
| 29 | 通过 | 百关独立复算、40 万次固定策略试验及并行事件重放，历史 30 关、第 31 关、A/B/C、34 份分析及 39 个保护文件均复核。[百关](final/hundred.txt) · [历史](final/levels.txt) · [分析](final/analysis.txt) · [源文件](final/unchanged.json) |
| 30 | 通过 | 根工程 803、后端单元 16、真实 PG 22，共 841 项，通过且零跳过。游戏编辑器、后台、公开玩家与 API 生产构建通过。[游戏](final/game-tests.txt) · [API](final/api-tests.txt) · [PostgreSQL](final/api-postgres.txt) · [构建](final/local-build.txt) |
| 31 | 通过 | Windows Chrome 通过实际 Docker 双网关，完成后台发布、回滚、玩家跨版本通关及离线复验。[后台截图](admin/README.md) · [玩家截图](player/README.md) · [最终镜像](docker/compose-build-final.txt) |

初始发布为 R1。R2、R3、R4 是在专用验收数据库中通过真实操作产生的历史版本。可交付的初始化源仍对应 R1 的 100 关与 500 张素材。