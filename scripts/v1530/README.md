# 口袋动物捕捉 V1.2.0 · Stage5.3

本分支只交付隔离验收包。微信开发者工具导入交付根目录的 `wechat-review`。主域对宿主采用白名单，读写前缀为 `pocket.animals.53.r1:`，不开放原生广告、开放数据域、关系授权、云写入或外部请求。开发者工具自动建立的本机偏好不要加入运行清单。网页入口为 `web/index.html`，从同级 wechat-review 加载同一份 game.js。保留两者相对位置。

## 重新构建

在单独解压的 source 目录下使用 Node.js 24。实际执行环境为 24.22.0。在空的复验目录生成副本，不要把复验输出写进已验收目录。

```powershell
npm.cmd ci
npm.cmd run build:stage53
New-Item -ItemType Directory -Path ../recheck53
Copy-Item -LiteralPath wechat-minigame/dist-stage53 -Destination ../recheck53/wechat-review -Recurse
node scripts/v1520/web/install.mjs ../recheck53
node scripts/v1520/audit.mjs ../recheck53/wechat-review ../recheck53/reports
node scripts/v1520/web/check.mjs ../recheck53
node scripts/v1530/weak.mjs ../recheck53
node scripts/v1530/save/browser.mjs ../recheck53
```

验收使用普通编译。本地工程运行的是已有 210 关入口。默认构建命令 build:wechat 仍属于早先的兼容性验证，不能拿来替代 build:stage53。以下测试步骤会生成额外历史构建文件，仅在临时副本执行。

```powershell
npm.cmd run build:wechat
npm.cmd run build:stage51
npm.cmd run build:stage52
npm.cmd run build:stage53
node --test tests/wechat-stage53*.test.mjs
npm.cmd test
npm.cmd run test:wechat
```

## 测试隔离与复跑

- 广告、排行榜的商业模块在测试进程中加载。测试控制时钟和本地平台返回值。线上测试需另有策划授权、合规测试账号和指定测试环境。禁止以试玩包的离线结果代替在线验收。
- `save/legacy-saves.json.gz` 是旧版正式代码在内存中运行后生成的隔离输入。没有真实微信玩家数据。重建输入时另需 V1.1.0 的独立只读工作区，详见 save/legacy.mjs。常规回归只需本仓库。
- `rank/evidence.mjs` 对照历史开放域文件，依次传入临时报告目录、V1.1.0 微信交付目录和 Stage5.2 源码目录。不能把客户端再次读取作为云端原子写入的证明。
- `protection.py` 用于原归档机器的全量保护比对，需要 Git 历史、原发行工作区、旧 ZIP、上版解压目录及冻结资源目录。普通离线复验可用 audit.mjs 与包内的 SHA256SUMS.txt。单独校验美术需要 Stage4.3 母版及 sharp 路径，执行 `node scripts/v1520/art/audit.mjs <母版目录> ../recheck53/reports <sharp路径> 53`。
- `packages.py` 在归档机器上按文件和 SHA-256 对照两个本地微信目录。只生成统计报告，不优化或改写美术文件。
- 网页回归使用本机 Chrome，可通过 CHROME 指定程序路径。长测每版实跑至少半小时，不能通过修改时钟加快。需要同机上一版解压目录，内含 web 和 wechat-review。以下示例假设已将它放在 ../before52。

```powershell
node scripts/v1530/bench.mjs ../before52 ../recheck53 4
node scripts/v1530/startup.mjs ../before52 ../recheck53
node scripts/v1530/timeline.mjs ../before52 ../recheck53
node scripts/v1530/profile.mjs ../before52 ../recheck53
node scripts/v1530/soak.mjs ../before52 ../recheck53/reports/soak-before.json
node scripts/v1530/soak.mjs ../recheck53 ../recheck53/reports/soak-final.json
python -B -X utf8 scripts/v1530/performance.py ../recheck53
```

## 开发边界

Stage5.3 仍使用已冻结的图鉴运行贴图与九个普通分包。compactCatalog 只对同构字段名去重，逐项检查对象及序列化结果。广告只增加原生回调丢失的保护。排行榜在原双键协议上复核新成绩，旧设备、延后覆盖及网络异常仍有竞态，交付报告列为联网阻塞。没有为当前包新增在线能力。
