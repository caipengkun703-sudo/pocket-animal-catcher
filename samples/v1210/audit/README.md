# Stage2.1　正式数据、图鉴与引擎保护

2026 年 12 月 14 日，基线为 Stage2 的 01cb20e，工作分支为 feature/v1.2.0-pixel-art-v2。正式包基准为 v1.1.0（62bc7a2）。仅在 samples/v1210 下维护此次独立样例。

## 原始数据备份

[官方 125 关备份](../backup/official-125.zip) 含 index.json 和按正式展示顺序命名的 125 份完整关卡记录。各记录保存原版关卡对象、版本、动物关联及五槽无道具通关证明。清单同时列出原画及剪影路径和校验值，原图本体保留在正式工程中。没有将玩家存档装入备份。

- ZIP 的 SHA-256 为 `bd0bc6416c1076247ec2a352e935facd1422ebc8662ade26ee22284821f452d5`。打包后解压，逐文件与正式数据源重新比对，126 份文件完全一致。
- 125 个动物 ID 及关卡 ID 各自唯一，关卡指纹和原证明指纹全部匹配。125 份原证明逐关验证，共 6013 步。250 份正式图鉴原画与剪影的源文件、运行包路径及构建后文件散列分别匹配。
- 共享引擎 20 个文件散列清单的规范化 JSON 摘要为 `b42961925ad371ac5a470898c4fe35dc29a2fb8dadfc4b1cf88836553036c454`，与 Stage2 一致。另核对 154 份源码清单（包含部分引擎文件），覆盖正式引擎、微信、编辑器、分析器和业务代码。
- V1.1.0 正式上传目录的 320 个文件逐项比对发布清单一致，共 31,012,133 字节。仅以只读方式检查。Stage2 验收包 SHA-256 为 `956c5e092ea20f00652aa53404c4898b2aa7922061770ac22cb0c631aa47c15b`，此前已提交的 163 个样例文件均与压缩包内对应文件逐字节匹配。
- 机器记录见 [protection.json](protection.json)。125 关及美术资源详见 catalog，20 个引擎文件详见 engines。备份用于核对或离线还原，请解至新的空目录，勿覆盖线上包或玩家存档。

## 十组身份核对

| 编号 | 名称 | 正式展示关 | 分类 | animalId | levelId |
|---|---|---:|---|---|---|
| R01 | 小鸡 | 1 | 家养 | animal-domestic-001 | expert-animal-domestic-001 |
| R02 | 奶牛 | 57 | 家养 | animal-domestic-004 | expert-animal-domestic-004 |
| R03 | 赤狐 | 2 | 森林 | animal-forest-001 | expert-animal-forest-001 |
| R04 | 大熊猫 | 41 | 森林 | animal-forest-010 | expert-animal-forest-010 |
| R05 | 狮子 | 3 | 草原 | animal-grassland-001 | expert-animal-grassland-001 |
| R06 | 长颈鹿 | 81 | 草原 | animal-grassland-003 | expert-animal-grassland-003 |
| R07 | 海豚 | 32 | 海洋 | animal-ocean-001 | expert-animal-ocean-001 |
| R08 | 小丑鱼 | 92 | 海洋 | animal-ocean-014 | expert-animal-ocean-014 |
| R09 | 水豚 | 112 | 动物园 | animal-zoo-011 | zoo-011 |
| R10 | 火烈鸟 | 12 | 草原 | animal-grassland-020 | expert-animal-grassland-020 |

水豚的目录排序为 112，关卡内原始 order 为 111，保留两者。火烈鸟沿用正式草原分类与第 12 关映射。R01–R10 仅供验收索引。见 [新旧映射与证明记录](identity.json)，逐份核对新旧关卡元数据、原画及剪影、六色矩阵、证明指纹和五槽重放结果。

## 存档、排行及正式业务

微信正式存档主键 `animal-catcher.wechat.player.v2`、备份及兼容 v1 的读取逻辑未改动。三个广告位、六个场景、朋友关系与托管字段 `animal_collection_count_v1`（0–125）沿用正式配置。样例不接入上述服务，微信试玩仅使用本局内存，离开样例即丢弃。不读取、不复写正式存档，不上报收藏或重复解锁。仅用代码、校验值与自动化夹具确认隔离，未访问真实玩家档案。

后续若将重制关卡接入正式版本，应按 levelId、版本及指纹区分未完成旧局。建议保留原局至打完或由玩家选择重开，仅切换对应局内数据。旧通关和收藏按原有稳定 ID 保留，不能按新指纹重新发放。此阶段不执行迁移。

## 实际自动化回归

| 命令与原始输出 | 通过 | 失败 | 跳过 |
|---|---:|---:|---:|
| [npm test](full.txt) | 1354 | 0 | 0 |
| [npm run test:wechat](wechat.txt) | 323 | 0 | 0 |

两次执行有覆盖重叠，勿将两行相加作为不同用例总数。微信专项为本机自动化，真机辨识度与操作反馈另待策划验收。可在完整仓库根目录运行 `node samples/v1210/audit/check.mjs D:/AnimalCatcher` 核验正式构建、验收 ZIP 和备份（须保留本地 Git 历史及上述两份基线），运行 `node samples/v1210/audit/identity.mjs` 重放新旧样例并核对 ID。
