# V0.24.1 内容 API 与版本模型

管理后台和在线玩家分别使用管理接口与公开接口。鉴权、管理员会话和错误结构沿用 V0.24.0。新增路由的参数、权限和内容类型由注册路由时的同一份定义生成；已登录管理员和只读用户可从 `GET /api/content/openapi.json` 查看当前文档。[内容 API 的 OpenAPI 3.1 文件](content-openapi.json) · [登录与 CSRF](../v0240/api.md)

## 管理端操作

管理读写响应使用 `{ok:true,data,requestId}`。失败响应使用 `{ok:false,error:{code,message},requestId}`。PNG 接口成功时直接返回原始字节。变更接口要求 admin 角色、有效 HttpOnly 会话及 `X-CSRF-Token`。接口要求与服务器来源允许列表一致。

| 操作 | 方法和路径 | 参数或返回 |
|---|---|---|
| 工作区与列表 | GET /api/admin/content | 返回 revision、activeReleaseId、categories、animals、levels 和 releases。每条关卡给出稳定 ID、当前草案版本、已发布版本、关联动物、名称、排序、启用状态、有效像素、球数、已验证状态、评分、等级和实际 board 缩略图矩阵。 |
| 私有关卡历史 | GET /api/admin/levels/{levelId} | 按版本倒序列出完整关卡、证明、分析摘要、指纹和创建时间。仅 admin 可以读取。 |
| 单个或批量导入 | POST /api/admin/levels/import | `{revision, entries:[{levelId,animalId,name,level,proof,analysisSummary?,expectedVersion?}]}`。最多 100 条、每条最多 256 KiB、请求正文最多 8 MiB。新增关卡初始停用。可用详情中的 level、proof 和关联字段导出后重新导入。 |
| 修改名称或启停 | POST /api/admin/levels/configure | `{revision,levelId,name?,enabled?}`。展示名称修改产生新关卡版本。启停与目录排序写入工作区。 |
| 排序 | POST /api/admin/levels/order | `{revision,levelIds:[...]}`，必须包含工作区的全部关卡 ID，各出现一次。 |
| 恢复单关 | POST /api/admin/levels/restore | `{revision,levelId,version}`，将指定版本的内容复制为新的草案版本。 |
| 动物资料及素材历史 | GET /api/admin/animals/{animalId} | 返回各版本的资料、五种图片摘要及建立时间。 |
| 编辑动物 | POST /api/admin/animals/edit | `{revision,animalId,name?,description?,enabled?}`，修改后追加资料版本。 |
| 上传素材 | POST /api/admin/animals/upload | `{revision,animalId,kind,base64}`。kind 为 collection 或 silhouette。发送纯 Base64 编码 PNG，原始字节上限 2 MiB。后端解码、检查像素和摘要，响应成功后才切换动物草案的引用。 |
| 后台素材预览 | GET /api/admin/assets/{sha256} | 按 64 位小写十六进制摘要读取已登记的 PNG。 |
| 发布前预览 | POST /api/admin/releases/preview | `{revision}`。重新检查全部启用关卡、动物与素材，返回待发布关卡顺序及版本、动物数、素材数。 |
| 整体发布 | POST /api/admin/releases/publish | `{revision,note}`，成功返回新 releaseId、清单 SHA-256 和工作区修订号。 |
| 内部完整发布记录 | GET /api/admin/releases/{releaseId} | 返回清单、发布时间、发布管理员、说明、SHA-256 及整本动物目录的内容摘要版本。仅 admin 可以读取。 |
| 整体回滚 | POST /api/admin/releases/rollback | `{revision,releaseId}`，重验该历史清单及全部资源，切换当前发布指针并写入审计。 |

关卡导入后可以从关卡历史比较两个版本的原始 board、queue、rules 和关联信息。等级与分数沿用与该关卡指纹匹配的分析摘要；没有适用评分时显示空值。评分不参与可解性批准。

每次读取工作区获得整数 `revision`。编辑、预览及发布都携带该值。服务端在同一事务内锁定目录、比较修订号并完成写入；两人同时编辑时后到请求返回 409。客户端应刷新并确认其他人的修改后再尝试。相同管理员使用相同修订号和说明重试刚完成的发布，会收到原发布结果。

重复执行首次百关导入时，已有的初始化回执会返回当前发布指针。首次执行需使用空业务目录。若已有动物、分类、关卡或发布记录而缺少该回执，命令返回冲突并保留现有数据。

## 服务端门禁与事务

导入、发布、历史版本复验均调用共享协议检查和共享引擎的五槽无道具通关证明重放。目录 ID 必须等于文件内部 ID。绑定、球 ID、容量守恒、证明指纹和真实胜负结果均由服务器判断。单条非法项会使整批回滚。对于可解析的条目，错误消息指出关卡 ID 或缺失 ID 的批内位置。整次正文超过网关或服务上限、JSON 语法损坏等发生在逐项解析之前，响应只能定位到请求。

启用的关卡需要有效且启用的关联动物。每个展示动物的五类素材均须有登记记录及可读、摘要相符的文件。发布检查、冻结清单、记录关卡与素材成员、切换指针和审计提交在同一 PostgreSQL 事务内完成。失败保留此前的正式指针。提交后的关卡版本、动物版本和清单均为追加式历史。回滚只更新正式指针，保留已发布记录和策划工作区；如果要在旧版基础上继续编辑，应从历史版本执行恢复。

图片文件以内容摘要命名，不使用上传者提供的文件名。文件落盘后事务中更新草案引用。若事务随后失败，卷中可能留下尚未被数据库引用的内容文件；公开素材接口只允许读取指定历史发布清单列出的摘要。备份时分别保护数据库和素材卷。

## 玩家公开读取

| 方法和路径 | 内容 |
|---|---|
| GET /api/public/current | `{releaseId,sha256}`。用于发现新版本，不缓存活动指针。 |
| GET /api/public/releases/{releaseId} | `{releaseId,sha256,manifest}`。manifest 含版本化关卡顺序、启用动物和动物版本、分类、资源摘要与字节数；管理元数据经私有接口读取。 |
| GET /api/public/releases/{releaseId}/levels/{levelId}/{version} | `{levelId,version,level,sha256}`。level 仅保留公开玩法协议字段，包括 board、rules、generation、queue 与调色板。 |
| GET /api/public/releases/{releaseId}/assets/{sha256} | 属于该清单的原始 PNG。 |

清单和公开关卡的 SHA-256 使用 UTF-8 JSON，递归按对象键排序，保留数组顺序。素材摘要使用原始字节。玩家端应先校验活动指针与清单摘要，再按同一 releaseId 获取每个关卡和素材。冻结资源成功响应允许不可变缓存，404 与校验错误响应保留 no-store。曾正式发布的历史版本继续可读，供已经开始的挑战恢复；当前接口返回当下正式目录。未公开的关卡版本和素材均返回 404。

玩家接口不返回管理员身份、发布说明、系统连接、审计记录、内部解法、预制 referenceSolution 或难度分析。公共只读路由配置独立限流，允许一次下载百关的清单、100 个关卡和 500 个素材引用。管理员写入与登录保持独立的来源、权限和请求配额校验。

## 复测

将 `TEST_DATABASE_URL` 指向允许创建临时 schema 的专用测试 PostgreSQL 后，在项目根运行 `npm --prefix backend run test:db`。专项用例以真实 PostgreSQL、真实共享引擎、实际 PNG 和独立临时文件目录覆盖发布及失败路径、并发、回滚、鉴权与资料版本。[真实服务测试记录](native/publication-service-tests.txt)


在已执行后台浏览器发布及回滚验收的隔离 Compose 项目根目录，可以重放卷持久性检查。命令会实际替换该项目的六个容器，并在重建前后验证具名卷、全部素材摘要、数据库行、四次发布及历史图片的 HTTP 响应。将项目名和参数路径替换为本机验收实例的实际值。

```sh
python3 scripts/v0241/verify-volumes.py --project animal-catcher-v0240 --browser-result docs/v0241/admin/docker/result.json --output volume-restart.json --recreate-qa-containers
```

备份线上内容时，先暂停后台写入，再导出 PostgreSQL 并归档同一套 content_assets 卷，同时保存发布号及清单摘要。恢复到独立目标卷和数据库后，核对公开清单、素材 SHA-256 及历史图片读取，再重新开放写入。数据库备份本身不包含 PNG 字节。[容器重建与逐文件校验记录](docker/volume-restart.json)
