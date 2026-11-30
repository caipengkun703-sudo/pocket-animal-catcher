# Docker Compose 实机验证

Windows 11 宿主上没有已安装的 Docker Desktop 引擎。本次使用本机隔离虚拟机运行 Linux Docker daemon，使用工程中的 Dockerfile、Compose 文件、依赖锁、SQL 和初始化脚本。虚拟机为 Alpine 3.22.4（x86-64）。nginx 提供已构建的 Vue 后台，并把同源 /api 请求转到 Fastify。数据库和 API 端口在容器网络内使用。[环境、镜像摘要与数据结果](compose-db.json)

## 执行记录

1. 在测试环境运行 `python3 infra/init-env.py` 生成三组临时独立密码，执行 `docker compose config --quiet`。另以 HTTPS 测试源验证生产覆盖配置能正确解析。
2. 从官方仓库拉取基础镜像。第一次连接 registry 发生 EOF，重试成功。执行 `docker compose --progress plain build` 以及 `docker compose --progress plain up --build -d --wait`。nginx、Fastify 和 PostgreSQL 均 healthy，一次性迁移服务以 0 退出。[首次连接记录](compose-first.txt) · [构建输出](compose-build.txt) · [最终启动状态](compose-up.txt)
3. 在独立数据库通过交付的 CLI 分别建立管理员和只读验收账号。通过 `python3 infra/database-backup.py --compose backup <备份路径>` 生成真实自定义格式备份，再用 `--compose restore <备份路径> --new-database <新库名>` 恢复。源库与新库之间比对 21 张表的行数及完整行内容摘要，并核对两个账号与迁移记录。[恢复结果](compose-db.json)
4. 在该测试项目执行 `docker compose down` 和 `docker compose up -d --wait`。重建后的数据库容器 ID 改变，命名卷中的数据复核一致，就绪探针正常。
5. 从 nginx 入口访问生产 HTML、OpenAPI 和受保护 API。两种角色均使用原账号重新登录，审计访问分别返回 200 与 403，退出后原会话返回 401。[HTTP 实测](http.json) · [容器实际请求日志节选](request-log-sample.json)

6. 在同一隔离 Linux 环境启动发行版 Chromium 142，直接打开 nginx 的 8080 端口。使用重建前创建的两个账号执行 13 项真实浏览器检查，5 张截图、零页面异常。Windows Chrome 158 的另一次独立验收还检查了配置错误的第二来源。两次覆盖相同的基础流程，分别记账。[Compose 浏览器原始记录](browser/result.json) · [生产首页截图](browser/dashboard.png) · [只读后台窄屏](browser/viewer-mobile.png)

两次配置修正均做了实际复验。API 内部健康检查曾受到极低业务限流阈值影响；nginx 的本机探针在继承代理设置时曾收到 502。最终版本的 nginx 探针直连 127.0.0.1，API 的回环健康检查排除业务限流。部署方可在上述启动日志核对最终的健康状态。

本轮在本机完成部署和数据恢复。正式域名、证书配置、跨机备份保管和生产恢复演练由实际部署环境决定。
