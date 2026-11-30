# Windows 本地部署、升级与回滚

## 启动

在安装了 Python 3.11+、支持 Linux 容器的 Docker Engine 及 Compose v2 的 Windows 主机上，进入解压后的工程根目录。首次部署执行以下命令。

```powershell
python infra/init-env.py
docker compose up --build -d --wait
docker compose ps -a
docker compose run --rm migrate npm run admin:create -- --username operator --role admin
```

按命令行提示输入管理员密码。新安装会依次创建数据库、执行两版迁移和运行百关初始化任务。正常情况下 migrate、seed 进程均以 0 退出，db、backend、admin 和 player 四个服务持续运行并通过健康检查。

- [管理后台](http://127.0.0.1:8080/)可管理关卡、动物及发布版本。
- [在线游戏](http://127.0.0.1:8081/play/)从玩家网关读取正式发布内容。改变端口时，在本机私有 `.env` 中一起调整 `ADMIN_PORT`、`PLAYER_PORT`、`CORS_ORIGINS`。端口影响浏览器会话、缓存与存档可见性。
- 本地游戏与编辑器可另行运行 `npm ci`、`npm run dev`。沿用原存档时保留原来的浏览器、域名和端口。仅把独立的 `player-dist` 发布到玩家站点；完整的离线与编辑器发行包包含供策划使用的通关证明，应保存在内部。
- 单独重验初始化可运行 `docker compose run --rm --no-deps seed`。已有初始发布回执时保留现有目录及发布指针。复核首版全部内容可运行 `docker compose run --rm --no-deps seed node /app/scripts/v0241/verify-seed.mjs`。

## 从 V0.24.0 升级

保留已有的私有 `.env`、项目名及 PostgreSQL 卷，预先备份数据库。默认 Compose 项目名沿用 `animal-catcher-v0240`；原来用自定义 `-p` 或 `COMPOSE_PROJECT_NAME` 部署的实例须沿用相同的值。对既有 V0.24.0 实例，在维护窗口从新工程运行 `docker compose up --build -d --wait`。启动前确认 CORS 包含管理端的真实源，更新自定义端口。升级沿用管理员和审计数据。初始化仅处理有明确回执的百关版本或空的内容目录，遇到预填充且未标记的数据会报告冲突，需在独立副本上处理。

## 备份与恢复

PostgreSQL 具名卷 `pgdata` 保存版本、目录、授权和审计。具名卷 `content_assets` 保存由 SHA-256 寻址的原始 PNG。需要同时保管数据库转储、素材副本、摘要和实例私有环境配置。数据库脚本的 `--database` 默认值为 `animal_catcher`，自定义数据库应传入实际名称。备份包含敏感的内部记录，存放在工程和玩家静态目录之外。

以下为本地管理员 PowerShell 示例。维护期间暂停管理写入及其他后台任务；每次选择新的备份目录。

```powershell
$backupDir = Join-Path (Split-Path (Get-Location)) ('ac-content-' + (Get-Date -Format yyyyMMdd-HHmmss))
New-Item -ItemType Directory -Path $backupDir | Out-Null
docker compose stop admin
python infra/database-backup.py --compose backup (Join-Path $backupDir 'catalog.dump')
docker compose cp backend:/var/lib/animal-catcher/assets (Join-Path $backupDir 'assets')
docker compose start admin
```

恢复演练使用独立 Compose 项目及新的数据库、素材卷。先启动新项目的 db、migrate，向空卷恢复持有对应 SHA 的 PNG（目录和文件应允许容器内 node 用户读写），再用 `python infra/database-backup.py --compose restore <备份文件> --new-database animal_catcher_restored` 恢复至新库，把 `APP_DATABASE` 指向它。数据库和素材必须来自同一个维护窗口。保留原实例，验证当前发布指针、首版 100 条证明、公开清单及每个文件摘要后再切流。实际 PostgreSQL 恢复和具名卷重建证据分别见[数据库恢复](native/backup-restore.json)和[容器重建](docker/volume-restart.json)。

## 策划操作

在「关卡」导入一个带证明的配置或整批配置，选定稳定动物 ID，设置排序及启停。在「动物」编辑介绍及图鉴素材。工作区修订冲突时先刷新再重新应用改动。在发布页预览差异，填写说明并确认发布。发布持有事务，重新验证全部启用关卡、证明和素材；成功后原子切换活动版本。

单关历史恢复会创建新工作版本，可以先预览再发布。整次发行回滚会重新检查冻结清单、证明和素材，切换活动指针并记录管理员审计。工作草案继续保留，后续发布前应再核对预览。原来进行中的挑战仍可使用已正式发布的旧版。

## 服务与数据

| 位置 | 职责 |
| --- | --- |
| `database/migrations/002_content_releases.sql` | 添加关卡及动物版本、内容索引、发布快照及成员、活动版本和种子回执，并约束不可变历史 |
| `backend/src/seed-content.ts` | 从私有 V2 包和美术清单验证及导入初始数据 |
| `backend/src/content-*.ts` | 实际协议、共享引擎重放、PNG 解码、工作区、事务、审计及读写接口 |
| `infra/player/`、`admin/` | 独立玩家和管理端网关与镜像 |
| `game/remote-*.mjs` | 验证公开数据、按摘要缓存和固定挑战开局版本 |
| `scripts/v0241/` | 百关核对、匿名读取、浏览器验收及卷持久性复测 |

文件适配器通过 `AssetStore.put/read` 访问内容。Compose 传入 `ASSET_DIR=/var/lib/animal-catcher/assets`；直接启动 Node 的开发环境可在私有 backend/.env 中将它指定为持久目录，导入与服务应使用同一个目录。数据库连接分别使用迁移者和应用角色。

本次验证环境为 Windows 本机通过 WHPX/QEMU 运行的 Linux Docker Engine，并通过 Windows Chrome 实际访问两个站点。生产覆盖配置要求两个 HTTPS 来源及安全 Cookie，TLS 终止、域名、容量压测与公网部署属于后续上线操作。