# 动物捕捉器 V0.24.0 验收报告

V0.24.0 以 V0.23.8 交付提交 `64776f72d73f68a769c3e5348851f639821759eb` 建立独立发布分支。总包及管理 API 的版本为 V0.24.0。游戏和编辑器保留 V0.23.8 的界面版本标识，继续从浏览器本地读取数据。新部署的 PostgreSQL 从空业务目录起步，策划和玩家现有的本地记录无需迁移到服务器。

Windows 上先在独立工作区执行 `npm ci`，再运行测试、生产构建、百关验证、历史 30 关、手动第 31 关、绑定 A/B/C 和分析回归，所有基线命令退出码均为 0。开发前与交付前各实际运行了 793 项原有测试。另运行了 14 项服务测试、11 项真实 PostgreSQL 后端集成测试；三组共 **818 项，零失败、零跳过**。数据库约束、恢复和浏览器场景另列，未叠加到这个数字。[基线日志](baseline/) · [最终游戏测试](final/client-tests.txt) · [后端服务测试](backend-unit.txt) · [后端集成测试](backend-postgres.txt)

## 逐项验收

| # | 要求 | 实测结果与证据 |
|---|---|---|
| 1 | 后端启动 | Windows 本机与 Linux 容器均实际启动 Fastify，管理员页面通过 HTTP 获取当前版本及连接状态。[浏览器记录](browser/result.json) |
| 2 | PostgreSQL 连接 | 原生 PostgreSQL 17.6 和容器 PostgreSQL 17.12 均通过就绪检查。数据库、迁移和日常请求分别使用不同权限账号。[部署复验](compose/compose-db.json) |
| 3 | 数据库迁移 | 空库成功应用 001；重复执行跳过已应用变更，并测试失败回滚及迁移内容漂移检测。Compose 一次性迁移容器正常退出，退出码 0。[后端集成测试](backend-postgres.txt) |
| 4 | 登录及退出 | 从后台深链登录、刷新恢复会话、退出后旧会话失效，另一个标签页同步退出。[实测截图和过程](browser/README.md) |
| 5 | 未授权请求 | 匿名访问受保护接口返回 401；只读用户查审计返回 403。已验证会话过期、账号停用、来源控制和退出 CSRF 校验。[接口测试](backend-postgres.txt) |
| 6 | 参数校验 | 校验 JSON 类型、必填字段、额外字段、内容类型和正文大小，错误响应保留请求编号。[服务测试](backend-unit.txt) |
| 7 | 统一异常处理 | 覆盖 400、401、403、404、413、415、429、500 和就绪失败的 503；请求日志记录路由模板、状态、耗时和请求编号。[错误结构与限流](api.md) |
| 8 | 后台页面 | 登录、首页、侧栏、系统审计均已在浏览器实际操作。关卡、动物、玩家、运营、分析五个入口显示“待开发”。Windows Chrome 158 通过 14 项，Linux Chromium 142 直接访问 Compose 内 nginx 通过 13 项。两者均覆盖刷新深链和 390 像素窄屏。[Windows 记录](browser/result.json) · [Linux 容器入口记录](compose/browser/result.json) |
| 9 | 数据库备份和恢复 | 原生环境执行 25 项关系和恢复检查。在 Compose 另做一次真实备份、恢复至全新库、比对 21 张表，并重建容器验证原命名卷保留两个验收账号。[逐表 SHA-256](database-verification.json) · [容器恢复证据](compose/compose-db.json) |
| 10 | Compose 实际启动 | Windows 宿主上的隔离 Alpine Linux 虚拟机，Docker Engine 28.3.3、Compose 2.36.2。实际执行生产镜像构建及 `docker compose up --build -d --wait`，三个长驻服务通过健康检查。[构建输出](compose/compose-build.txt) · [启动输出](compose/compose-up.txt) |
| 11 | 百关证明 | 开发前和交付前均完成 100/100 关五槽无道具证明及并行捕捉重放，每轮重新计算原 400,000 局策略试验。另将 100 个稳定关卡 ID、动物 ID、关卡数据及证明写入验收事务，逆序排列后逐一读回相等并回滚。[百关回归](final/hundred.txt) · [数据库 ID 往返](identity-roundtrip.txt) |
| 12 | 历史测试和本地能力 | 原 793/793 全过，39 个保护文件通过。与原交付 ZIP 逐字节比较游戏、编辑器、关卡、图鉴、测试等 9 个目录，共 2,423 个文件相同。实际拦截全部 API 与跨源请求后，第 001 关仍能合法取球，28×28 编辑草稿可保存、刷新并完整恢复。另回归 24 张原生 PNG、6 类高清图及本地签到。[浏览器隔离记录](local-browser/offline.json) · [原包比对](frozen-v0238.json) · [保护文件](final/protected.txt) · [无损](local-browser/native/browser-cases.json) · [高清](local-browser/hd/after/report.json) |
| 13 | 后端专项测试 | Fastify/安全/接口 14 项、真实 PostgreSQL 集成 11 项全过，涵盖并发登录限制、撤销、操作审计、迁移和健康检查。[单元](backend-unit.txt) · [集成](backend-postgres.txt) |
| 14 | 生产构建 | 游戏与编辑器、独立后台的 Vue 类型检查及 Vite 构建成功。API 的 TypeScript 构建成功，相同源文件在 Linux 容器中也已构建。[游戏](final/game-build.txt) · [管理后台](final/admin-build.txt) · [容器](compose/compose-build.txt) · [源码包清洁重建](final/package-rebuild.json) |
| 15 | 凭据保护 | 无预置管理密码。管理员使用带独立盐的 scrypt，数据库只保存会话摘要，登录及操作日志不记密码、Cookie 或令牌。对交付输入和测试中实际生成的数据库凭据进行了内容检查。[凭据检查说明](sensitive-check.md) · [实测结果](credential-scan.json) |

## 使用与交付

- [Docker 实测](compose/README.md)。[部署与备份恢复](deployment.md) 包括 Windows、Compose、多角色、开发/生产配置和恢复后的切换步骤。
- [数据库结构和约束](database.md) · [可缩放 ER 图](database-er.svg) · [API 文档](api.md) · [OpenAPI 3.0.3](openapi.json)。
- [实际管理后台截图](browser/README.md)。本包源码和本机编译产物分别在 `backend/`、`admin/`、`dist/`、`backend/dist/` 与 `admin/dist/`。
- ZIP 内 `git-history/source.json`、`changes.txt`、`commits.txt` 和 `project.bundle` 记录基线、改动清单及完整历史。解压后可用 `git clone --branch release/v0240 git-history/project.bundle restored-project` 恢复仓库。根目录的 `MANIFEST.sha256` 记录包内文件指纹。

## 实测发现和限制

- 部署实测发现两个探针问题。业务限流设为每分钟 1 次时，同机容器探针曾收到 429。修复后，回环的两个只读健康探针不消耗业务配额；外部请求仍限流。管理端容器继承环境中的代理时，探针曾收到 502，现已要求此探针直连容器自身，并实测重新启动成功。
- 首次从 Docker Hub 拉取镜像遇到网络 EOF，重试后获得官方镜像。实际使用的摘要记录在 [容器报告](compose/compose-db.json)。后续标签更新可能产生不同镜像。部署验收环境使用 Linux 容器；Windows 本机另行验证了原生 PostgreSQL、Node 和桌面浏览器。
- 生产覆盖配置已通过 Compose 配置校验。正式域名、公网 TLS 证书和外部反向代理由部署方配置，本轮未进行公网切流或真实线上压测。当前通用限流面向单 API 实例，同一反向代理后的请求共享连接来源配额。[生产配置](deployment.md)
- 本阶段采用 `pg`、带版本及校验和的 SQL 迁移和数据库约束。管理员、管理员会话与审计已有可操作的接口。其他业务实体已建立表与关系，在线关卡发布和玩家云存档均留在后续业务阶段。
