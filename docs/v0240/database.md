# 数据库结构与验收

PostgreSQL 把后台鉴权、运营内容及玩家数据放在同一业务库，以外键约束实体关系。安装后账号、关卡和玩家数据为空，由单独命令创建首个管理员。正式游戏和编辑器仍按既有本地机制运行。线上发布及云存档的业务写入接口留待后续版本。

![数据库实体关系图](database-er.svg)

图中箭头从被引用的记录指向保存外键的记录。体力与玩家是一对零或一；其余通常为一对多。限登录记录按请求来源和账号的摘要分别计数，可在账号不存在时写入，因此独立于管理员外键。[可放大的 ER 图](database-er.svg) · [图源](database-er.dot) · [精确字段、索引及约束](../../database/migrations/001_foundation.sql)

| 范围 | 表 | 标识与约束 |
|---|---|---|
| 管理员 | admins | UUID 主键，规范化登录名唯一，保存带盐密码哈希、角色与启用标志。 |
| 会话、限流 | admin_sessions、admin_login_limits | 会话令牌摘要唯一并带到期时间。登录限流键存摘要。 |
| 操作日志 | admin_audit_logs | 自增日志 ID、请求 ID、动作、时间、可选管理员。运营角色没有修改和删除日志的权限。 |
| 玩家 | players | 独立 UUID。现有浏览器玩家资料由本地应用继续管理。 |
| 分类、动物 | animal_categories、animals | 现有分类 ID 和 animalId 均以文本原值保存。展示编号唯一，排序可以独立调整。 |
| 目录、历史版本 | official_levels、level_versions | 稳定字符串关卡 ID，版本键为关卡 ID 加版本号。版本保存关联动物、正式 JSON、证明和 SHA-256，位置进度保持独立。 |
| 发布记录 | publication_records | 引用实际存在的关卡及版本，记录操作者与时间。 |
| 挑战 | challenge_sessions | UUID、玩家和正式版本。成功、失败及退出必须带结束时间，非终态不填写结束时间。 |
| 通关、收藏 | player_completions、player_collections | 每个玩家的同一关卡和同一动物分别唯一。通关引用本玩家的真实挑战。动物收藏同时引用挑战、产生收藏的版本及该版本的动物。 |
| 体力、库存 | player_energy、tool_inventory | 每个玩家一份非负体力；四种既有道具分别记账，数量非负。 |
| 广告奖励 | ad_reward_transactions | 唯一奖励流水，保存来源、场景和时间；带挑战时须属于同一玩家。 |
| 签到、里程碑 | sign_ins、collection_reward_claims | 玩家及业务日期唯一；玩家、分类及里程碑唯一。 |
| 运营配置 | operation_configs | 配置键及修订号联合主键，记录操作者和 JSON 对象。 |
| 行为事件 | player_events | 匿名事件 UUID，业务参数为 JSON 对象。可关联玩家、关卡版本或挑战。填写挑战须与玩家及关卡版本匹配。 |

业务及鉴权表共 20 张，迁移执行器另外维护 schema_migrations。每条迁移同时记录文件名、SHA-256 和执行时间；数据库事务和 advisory lock 串行化并发迁移。已应用文件与本地目录不一致时启动就绪检查和迁移会报错。对已发布结构的修改应新增下一条迁移。

数据库外键检查引用完整性。未来正式发布服务还需调用共享引擎检查像素、容量、通关证明及版本摘要；动物解锁和奖励发放需在相应事务内核实挑战胜负、业务资格和幂等凭证。本阶段保持这些接口关闭。

## 独立数据库验收

在 Windows 便携 PostgreSQL 17.6 运行了 25 项检查，包含迁移重跑、跨实体引用、重复奖励、运行账号权限和备份还原。测试使用随机数据库名称。21 张表各置入合成记录，比较恢复前后所有行的规范 JSON 哈希、审计序列下一编号和迁移校验和。备份文件仅在测试期间存在，报告只保存摘要。篡改备份后在创建目标数据库前被拒绝；现有数据库同名恢复被拒绝，原记录仍完整。[逐项实测](database-verification.json) · [复现脚本](../../infra/test-database.py)

复测需要 Python 3.11+、已编译的 backend 和 PostgreSQL 客户端。设置 PGHOST、PGPORT、PGUSER、PGPASSWORD，使测试操作者可以创建独立数据库并切换到 ac_owner。另设置 MIGRATION_DB_PASSWORD、APP_DB_PASSWORD 与该实例中现有角色一致。在工程根目录运行：

```sh
python infra/test-database.py --report docs/v0240/database-verification.json
```

空实例初始化还实测了角色创建成功、冲突角色的整笔事务拒绝及已捕获日志中无初始化口令。[角色引导报告](database-bootstrap.json)

本地 PostgreSQL 工具不在 PATH 时，用 `--bin-dir` 指定目录。运行中会创建专用随机库并在结束后清理。本脚本不会访问已有游戏关卡或浏览器玩家存档。

