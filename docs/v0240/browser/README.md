# 管理后台浏览器验收

在 Windows 11 的 Chrome 158.0.8127.37 上执行 Playwright。桌面视口为 1366×856，只读角色复验视口为 390×844。管理端使用生产构建，通过 Vite preview 的同源代理访问实际 Fastify 和本机 PostgreSQL 17.6。脚本创建临时数据库，执行迁移，调用正式 CLI 创建管理员和只读角色，结束后删除本次临时库。登录表单、导航、刷新和退出均通过浏览器实际操作。运行详情见[实测记录](result.json)。

| 操作 | 核对结果 |
| --- | --- |
| 匿名访问关卡深链 | 看到登录表单。受保护的概览和审计接口均返回 401。 |
| 错误密码、正确密码 | 拒绝错误密码并清空密码框。正确登录后进入原目标页面。 |
| 首页刷新 | 数据库连接状态和后台版本与实际 API 响应一致。 |
| 五个业务入口 | 关卡、动物、玩家、运营配置和数据分析各自显示待开发。逐页刷新保留当前入口。 |
| 系统管理 | 管理员看见实际登录、登录拒绝的审计记录，可以刷新日志和访问 OpenAPI。 |
| 跨标签页退出 | 两个已登录标签页都返回登录表单，原会话的查询返回 401。 |
| 只读角色 | 窄屏可以展开侧栏、查看当前会话。访问审计接口返回 403。 |
| 来源配置 | 使用同一生产预览的第二个本机主机名，API 守卫正确拒绝登录；页面提示核对允许来源的协议、主机和端口。 |
| 浏览器存储 | 认证 Cookie 具有 HttpOnly、SameSite=Strict 和 /api 路径。干净的浏览器上下文内 localStorage 与 sessionStorage 保持为空。 |

[登录页](login.png) · [后台首页](dashboard.png) · [待开发入口](pending-section.png) · [操作审计](system-audit.png) · [只读角色窄屏](viewer-mobile.png)

截图遮盖了测试账号标识。报告仅保存页面结果和响应状态码。

[开发服务、生产预览和端口配置](../../../admin/README.md)

## 复测

从项目根目录执行 `npm ci`、`npm --prefix backend ci`、`npm --prefix backend run build` 和 `npm run admin:build`。本机应已安装 Chrome；其他可用 Chromium 通道可用 `BROWSER_CHANNEL` 指定。

- 独立临时库模式。向当前进程提供 `ADMIN_BROWSER_OWNER_URL` 后运行 `npm run admin:browser`。指向测试 PostgreSQL，所用角色须能创建和删除自己的临时库。脚本分配本机临时端口。
- 已部署测试实例。提供 `ADMIN_ORIGIN` 及 `BROWSER_ADMIN_USER`、`BROWSER_ADMIN_PASSWORD`、`BROWSER_VIEWER_USER`、`BROWSER_VIEWER_PASSWORD`，在专用测试实例运行同一命令。这一路径会实际登录、触发一次登录失败、退出，并写入测试实例的审计日志。
- 设置 `ADMIN_REPORT_DIR` 可以将复测截图和 JSON 写入新的目录，保留本次交付记录。
