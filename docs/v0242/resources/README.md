# 策划导出单机游戏资源

用管理员账号登录独立管理后台，进入「发布管理」。在需要的发布版本旁点「查看清单」，再点「导出游戏资源包 ZIP」。进度按实际接收并验证的关卡和素材计数，可中途取消。所有内容通过验证后才会创建 ZIP。导出历史版本只读取该版本，也可在不更改活动发布和工作草案的情况下进行。

下载的 ZIP 可以解压到玩家静态构建的副本中。将整个新 `content/` 安装到 `player-dist/content/`，再原子部署这个静态目录。原来的 JS、HTML、音效和 `player-sw.js` 属于游戏程序，随玩家生产构建提供。保留同一浏览器来源可以继续使用已有存档。内容包只包含允许玩家读取的字段及原始 PNG；完整通关证明继续保存在开发工程与受控管理端。

| 路径 | 内容及校验 |
| --- | --- |
| `content/current.json` | 选中发布的 `releaseId` 与公开清单 SHA-256 |
| `content/releases/<releaseId>/manifest.json` | 冻结的发布清单，包含关卡顺序、版本、动物及分类、各类图片的摘要、尺寸、字节数 |
| `content/levels/<SHA-256>.json` | 原始公开玩法数据，使用递归键排序的 UTF-8 JSON。文件字节摘要与文件名一致 |
| `content/assets/<SHA-256>.png` | 原始图像文件，包含适用动物的 S、M、L、图鉴及剪影。检查签名、宽高、大小和完整 SHA-256 |

管理后台导出和本地内置资源共用清单、关卡和 PNG 校验。生成默认 R1 只使用工程内的百关包和原图，不需要数据库、HTTP 或登录。固定的 R1 摘要使意外更改原始像素、队列、关联、顺序或美术的构建失败。后续从管理后台导出其他正式发布时，使用所选发布的实际摘要。

## 实测

Windows Chrome 158 在本机 Linux Docker 的 nginx 管理站点先后导出当前 R1 与历史 R2，开发专用数据库在测试前后均以 R1 为活动版本。实际检查了两份 ZIP 的成员清单、关卡 ID、公开字段和全部 SHA-256。R1 的 602 个文件另与本地玩家构建的全部内容文件逐字节比较。另一次 Chrome 冷启动仅从后台下载的 ZIP 提供 content/，没有磁盘目录回退。玩家实际加载全部 100 关与 500 个 PNG，进入首关选球后队列从 62 颗变为 61 颗，未请求 API。[玩家实际读取管理端导出包](export-consumed.json)。

| 后台选择 | 关卡 | 动物 | PNG | ZIP 成员 | ZIP 字节 |
| --- | ---: | ---: | ---: | ---: | ---: |
| R1 | 100 | 100 | 500 | 602 | 941731 |
| R2 历史测试发布 | 99 | 100 | 500 | 601 | 945879 |

[R1 实际导出包](animal-catcher-content-R1.zip) · [操作截图](admin-export.png) · [访问记录和两个版本摘要](admin-export.json) · [管理镜像构建](docker-admin-build.txt)

在独立验收实例中复测时设置 `ADMIN_ORIGIN`、`QA_ACCOUNTS_FILE` 和可选 `EXPORT_RELEASE_IDS`（示例为 `1,2`），执行 `node scripts/v0242/verify-admin-export.mjs`。账号文件存于工程外，仅需 `admin.username` 与 `admin.password`。执行 `node --test tests/offline-content-export.test.mjs` 可单独测试不完整或跨版本数据被拦截。
