# 管理 API 与管理员鉴权

V0.24.0 提供 8 个 HTTP 接口。网页通过同源 `/api` 访问，在本机也可直连默认的 `http://127.0.0.1:4100`。后台登录身份独立于玩家本地存档。API 当前只读系统状态与管理员审计，业务数据写入端点未开放。

## 接口

| 方法 | 路径 | 权限 | 成功数据 |
|---|---|---|---|
| GET | `/api/health/live` | 公共 | `{"status":"live"}` |
| GET | `/api/health/ready` | 公共 | `{"status":"ready"}`，已连接 PostgreSQL，已应用迁移文件及校验和匹配 |
| GET | `/api/openapi.json` | 公共 | 标准 OpenAPI 3.0.3 文档 |
| POST | `/api/auth/login` | 公共，JSON | `admin={id,username,role}`、`csrfToken`，同时设置会话 Cookie |
| GET | `/api/auth/me` | 当前会话 | 当前管理员和 CSRF 令牌 |
| POST | `/api/auth/logout` | 当前会话及同会话 CSRF 令牌 | `{"loggedOut":true}`，立即撤销会话并清除 Cookie |
| GET | `/api/admin/overview` | admin、viewer | `{"database":"connected","version":"0.24.0"}` |
| GET | `/api/admin/audit` | admin | `entries`，按数字主键倒序的最近 50 条审计记录 |

普通响应均包含 `ok` 和 `requestId`。成功响应的业务字段放在 `data` 中。失败响应携带 `error.code` 与面向使用者的简短 `error.message`。响应头 `X-Request-Id` 与响应体一致，可用来关联请求日志和审计。OpenAPI 端点直接返回标准文档，CORS 预检使用 HTTP 204。[离线接口定义](openapi.json)

登录使用 `Content-Type: application/json`。请求体只允许 `username` 和 `password` 两个字符串。用户名长度 3–64，以字母或数字开头，可包含 ASCII 字母、数字、下划线、短横线和点，在数据库中以小写保存。密码创建长度 12–256，登录不修剪空格。浏览器请求携带 `credentials: 'include'`，退出时将登录或当前会话返回的值放入 `X-CSRF-Token` 请求头。CSRF 令牌只保存在页面内存中。

| HTTP | 业务错误码 | 含义 |
|---|---|---|
| 400 | INVALID_REQUEST | 参数、类型、未知登录字段或 JSON 格式错误 |
| 401 | INVALID_CREDENTIALS、UNAUTHENTICATED | 凭据错误，或会话已失效 |
| 403 | FORBIDDEN、CSRF_DENIED、ORIGIN_DENIED | 权限、退出令牌或来源检查未通过 |
| 404 | NOT_FOUND | 未定义的路径或方法 |
| 413 / 415 | REQUEST_TOO_LARGE、UNSUPPORTED_MEDIA | 请求超过 8 KiB，或登录正文格式不受支持 |
| 429 | RATE_LIMIT、LOGIN_LIMIT | 单实例请求或数据库登录失败配额已达上限；根据 Retry-After 重试 |
| 500 / 503 | INTERNAL_ERROR、NOT_READY | 意外错误或数据库/迁移尚未就绪 |

## 账号与权限

首次创建管理员需使用迁移账号从 `backend/` 运行以下命令。交互式终端会提示输入密码且不回显。自动化部署可以在该进程内注入 `ADMIN_PASSWORD`。命令不会生成默认账号，重复的用户名会失败，已有账号不会被替换。通过 Compose 操作的命令及角色授权见[部署说明](deployment.md)。

```sh
npm ci
npm run build
npm run migrate
npm run admin:create -- --username planner --role admin
npm start
```

日常 API 进程使用受限数据库账号。免管理员身份的健康探针仅返回存活或就绪状态。admin 和 viewer 都能查看后台首页，审计日志只允许 admin 读取；角色降级或账号禁用从下一次请求起生效。

密码使用 Node.js 的异步 scrypt（N=32768、r=8、p=3、16 字节随机盐、32 字节输出），使用恒定时间比较。服务器为每次成功登录生成新的 256 位随机会话令牌，数据库只保存 SHA-256 摘要。Cookie 使用 HttpOnly、SameSite=Strict 和 `Path=/api`；生产配置强制 Secure 与显式 HTTPS 浏览器源。默认会话有效期为 8 小时，同浏览器重新登录会撤销旧令牌。关闭网页不会自动退出，显式退出会立即使服务端记录失效。

## 运行配置

| 环境变量 | 开发默认值 | 用途 |
|---|---|---|
| DATABASE_URL | 必填 | PostgreSQL URL，进程启动检查协议、主机与库名 |
| NODE_ENV | development 行为 | development、test 或 production |
| HOST、PORT | 127.0.0.1、4100 | API 监听地址 |
| CORS_ORIGINS | http://127.0.0.1:5174 | 逗号分隔的完整来源，生产必须配置 HTTPS 原点。端口不同需要单列，不接受通配符和路径 |
| COOKIE_SECURE | production 为 true | 本机 HTTP 开发使用 false |
| SESSION_HOURS | 8 | 会话时长，范围 1–168 小时 |
| RATE_MAX | 240 | 每实例、每来源 IP 每分钟最大请求数 |
| LOGIN_MAX、LOGIN_WINDOW_MINUTES | 5、15 | 每用户名每窗口失败上限及窗口时长；IP 上限为同一配置的 5 倍 |
| LOG_LEVEL | info | fatal、error、warn、info、debug、trace、silent |

服务以直接网络连接识别 IP，忽略客户端自行提供的转发 IP。Compose 的同源反代下浏览器可能共享一个来源 IP 配额。多实例各自计算每分钟请求上限，账号/IP 登录失败窗口由所有实例共享 PostgreSQL 记录；限额检查与计数在同一事务中串行完成。服务每小时回收过期会话和过期失败窗口。

Compose 在 API 容器内每 5 秒经回环地址请求就绪端点。来自本机回环连接的 `GET /api/health/live` 和 `GET /api/health/ready` 独立于业务请求配额，仍执行正常的存活或数据库检查。通过 Nginx 访问这两个端点的请求继续计入反代配额。业务访问达到上限时，容器内就绪探针仍能准确报告 200 或 503。

请求日志写标准输出，包含请求编号、方法、路由模板、状态码和耗时。使用 Pino 的原始请求日志已关闭，应用不会记录密码、正文、查询字符串、Cookie、Authorization、CSRF 值或连接串。审计操作包括 `admin.provisioned`、`auth.login`、`auth.denied`、`auth.limited`、`auth.csrf_denied`、`auth.logout`、`audit.viewed`、`audit.forbidden`。时间由 PostgreSQL 生成。登录失败不记录尝试的用户名或原始 IP。

## 数据库迁移与测试

迁移命令在一个 PostgreSQL 事务内取得 advisory lock，按文件名前缀顺序应用新脚本，并在 `schema_migrations` 记录文件名、规范化换行后的 SHA-256 与时间。多实例并发运行也只执行一次。历史文件缺失、顺序改变、校验和不同都会中止执行；遇到 SQL 错误回滚本次全部变更。上线时先用迁移账号执行迁移与授权，再启动应用账号。

从 `backend/` 执行 `npm test` 运行服务与协议测试。`npm run test:db` 还需要设置 `TEST_DATABASE_URL` 指向专用 PostgreSQL 测试库；测试建立名称随机的独立 schema，并在完成后清理。缺少真实连接时此命令将失败。[独立测试](backend-unit.txt) · [PostgreSQL 集成测试](backend-postgres.txt)

本项目复用 Fastify JSON Schema 定义请求校验与 OpenAPI 文档。数据库事务始终持有同一个 pg 客户端，密码派生调用系统 Node.js crypto 实现。[Fastify 校验与序列化](https://fastify.dev/docs/latest/Reference/Validation-and-Serialization/) · [pg 事务](https://node-postgres.com/features/transactions) · [Node.js crypto](https://nodejs.org/api/crypto.html#cryptoscryptpassword-salt-keylen-options-callback)
