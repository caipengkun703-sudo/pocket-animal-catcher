# V0.24.0 部署、备份与恢复

游戏和编辑器可继续在工程根目录通过 `npm ci` 和 `npm run dev` 本地运行。后台和数据库是单独的服务。

## Windows 本地 Compose

使用具有 Linux 容器引擎的 Docker Desktop、Docker Compose v2 和 Python 3.11+。在解压后的工程根目录，用 PowerShell 执行：

```powershell
python infra/init-env.py
docker compose config --quiet
docker compose up --build -d --wait
docker compose ps -a
docker compose run --rm migrate npm run admin:create -- --username operator --role admin
```

最后一条命令交互输入新密码（12–256 个字符，终端隐藏输入）。首次安装没有默认应用管理员。新增只读用户时改用 `--role viewer`。打开 [本机管理后台](http://127.0.0.1:8080) 或 [就绪探针](http://127.0.0.1:8080/api/health/ready)。数据库和 API 仅在 Compose 内部网络监听；浏览器通过 nginx 同源访问。API 等数据库就绪并成功完成迁移后启动。[Compose 启动顺序](https://docs.docker.com/compose/how-tos/startup-order/)

`infra/init-env.py` 从 [.env.example](../../.env.example) 创建三个独立的随机数据库密码，只在本机 .env 保存。已有 .env 会保留。可编辑 ADMIN_PORT 与 CORS_ORIGINS 改变端口；CORS_ORIGINS 应包括浏览器实际使用的完整源地址（含端口）。对手工提供的数据库密码，使用不少于 32 个安全随机字节的十六进制编码，以便放入连接 URL。请限制 Windows 工作目录 ACL，并把凭证交给自己的密钥保管系统。

服务包含 db、migrate、backend、admin；一次性 migrate 正常退出码为 0。pgdata 命名卷保存数据。日常停止使用 `docker compose down`；再次启动同一项目与数据卷，可继续使用已有账号和记录。初始化 SQL 仅在空卷第一次启动时执行；修改文件中的密码不会更改已存在的数据库角色密码。

## 已有 PostgreSQL 的 Windows 开发环境

准备 PostgreSQL 17 客户端、Node.js 22.12+、npm。以本机数据库管理员连接新建的专用实例。先将 PGHOST、PGPORT、PGUSER 和 PGPASSWORD（或 pgpass.conf）设为该实例的连接信息。下列初始化命令面向全新的专用实例，角色名为 ac_owner、ac_api，数据库名为 animal_catcher。

```powershell
python infra/init-env.py
foreach ($line in Get-Content -LiteralPath .env) {
    if ($line -match '^(MIGRATION_DB_PASSWORD|APP_DB_PASSWORD)=(.+)$') {
        [Environment]::SetEnvironmentVariable($Matches[1], $Matches[2], 'Process')
    }
}
createdb --template template0 animal_catcher
psql -X -v ON_ERROR_STOP=1 -d animal_catcher -f infra/postgres/roles.sql

npm ci
npm --prefix backend ci
npm --prefix backend run build
$dbAddress = "${env:PGHOST}:${env:PGPORT}/animal_catcher"
$env:DATABASE_URL = "postgresql://ac_owner:${env:MIGRATION_DB_PASSWORD}@${dbAddress}"
npm --prefix backend run migrate
node infra/postgres/grant-runtime.cjs
npm --prefix backend run admin:create -- --username operator --role admin

$env:DATABASE_URL = "postgresql://ac_api:${env:APP_DB_PASSWORD}@${dbAddress}"
$env:NODE_ENV = 'development'
$env:CORS_ORIGINS = 'http://127.0.0.1:5174'
$env:COOKIE_SECURE = 'false'
npm --prefix backend start
```

再打开一个 PowerShell，在根目录执行 `npm run admin:dev`，访问 http://127.0.0.1:5174。管理员创建和迁移使用 DDL 所有者连接，运行 API 使用权限较小的 ac_api。数据库认证配置应启用 SCRAM。脚本使用的 PGHOST 和 PGPORT 在这条路径中必须显式设置，常见为 127.0.0.1 和 5432。

## 生产

1. 使用专用卷、应用服务账号和安全保管的独立密钥。部署前固定并记录审核过的镜像摘要，保留迁移前备份。
2. 在 .env 中将 PUBLIC_ORIGIN 设为完整的 HTTPS 管理后台源地址，例如 `https://admin.example.org`。在本机回环端口前配置 HTTPS 反向代理和有效证书，转发全部管理页面和 /api/。API 接受的来源必须与该地址一致。容器间连接限于受控内部网络；跨主机数据库另行配置 PostgreSQL TLS 和证书验证。
3. 执行 `docker compose -f compose.yaml -f compose.production.yaml config --quiet`，然后执行同样两个文件参数的 `up --build -d --wait`。该覆盖启用生产模式、HTTPS 来源限制和 Secure Cookie。HTTPS 证书与入口代理由部署方管理。
4. 按环境设定后端限流、会话有效期与日志等级，具体见 [API 文档](api.md)。默认部署为单个 API 实例；多实例部署前需统一请求限流的存储。登录失败计数和会话已使用共享数据库。
5. 控制 Docker 和数据卷的管理权限，备份另行加密并设置保留期限。修改数据库角色密码时先在维护窗口停止相关服务，执行相应角色的交互式密码更改，同步本地凭证后再重启。仅 `config --quiet` 用于日志验证，完整展开的 Compose 配置含运行凭证。

## 备份与恢复

下面的命令使用数据库容器中的 PostgreSQL 工具，适用于 Windows、macOS 和 Linux。数据库密码从容器运行环境取得。备份使用全库 custom archive、单次一致性快照和独立 SHA-256 文件，目标文件已存在时拒绝覆盖。目标目录文件系统需要支持硬链接，例如 NTFS/ext4。[PostgreSQL pg_dump](https://www.postgresql.org/docs/17/app-pgdump.html)

```powershell
python infra/database-backup.py --compose backup backups/before-upgrade.dump
python infra/database-backup.py --compose restore backups/before-upgrade.dump --new-database animal_catcher_restored
docker compose exec db psql -U postgres -d animal_catcher_restored -c "SELECT name,checksum FROM schema_migrations"
```

恢复仅接收可信备份和对应摘要。校验摘要和归档目录后，脚本创建全新目标库，以 ac_owner 在单一事务内恢复，然后重新授予 ac_api 鉴权所需权限。已有库不会被覆盖，恢复出错时新库留下供诊断。备份包括管理员密码哈希、会话摘要、玩家业务数据及管理员审计记录；集群角色密码、环境配置和 HTTP 证书需分别保管。新服务器先按初始化流程创建集群角色。[PostgreSQL pg_restore](https://www.postgresql.org/docs/17/app-pgrestore.html)

切换前保持旧库在线备查，暂停后台写入，对照备份时间检查目标库的目录、迁移和业务记录；在恢复库内撤销备份时间点的管理员会话并核对管理员角色。将 .env 的 APP_DATABASE 改为已验证的新库名，沿用同一套 Compose 文件重新部署。就绪探针通过后再开放后台。回滚可恢复以前的 APP_DATABASE；切换后的新写入需单独处理。

本机已有 PostgreSQL 时，去掉 `--compose`，设置常规 PGHOST、PGPORT、PGUSER、PGPASSWORD 或 pgpass.conf；可加 `--bin-dir` 指定工具目录。备份非默认库时传 `--database`。生产覆盖文件未改变 db 服务，因此日常备份可使用基础 Compose 在同一项目名下执行。数据库专测的实际恢复证据见 [逐表校验](database-verification.json)。

