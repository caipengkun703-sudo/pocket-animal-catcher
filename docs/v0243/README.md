# 动物捕捉器 V0.24.3

## Windows 玩家启动

解压 `distribution/animal-catcher-v0243-player.zip`，在解压出的 `play` 文件夹的**上一级**打开 PowerShell。安装了 Python 3 的电脑可直接运行以下命令。

```powershell
python -m http.server 8081 --bind 127.0.0.1
```

打开 [本机游戏](http://127.0.0.1:8081/play/)。第一次进入时等待“可离线挑战”，再断网或关闭静态文件进程。以后使用相同浏览器、地址和端口。直接双击 HTML 无法安装离线资源。没有 Python 时，完整工程解压后可运行 `npm run play`，提供相同的本机入口。玩家启动只需静态资源。

正式玩家的外部备份入口在「设置 → 本地存档」。升级前建议导出一份到浏览器之外。旧地址已安装的挑战会继续使用开局版本至结算。同一设备仍需保留旧挑战对应的已安装资源。更换电脑或清除浏览器数据前，可先结束未完成挑战再导出备份。

## 研发、内部测试及复测

工程要求 Node.js 22.12 或以上。此版实测使用 Windows、Node.js 24 与本机 Chrome。以下命令在工程根目录执行。

```powershell
npm ci
npm run build
npm run player:build
npm test
npm run verify:protected
npm run difficulty:verify
node scripts/v0242/verify-hundred.mjs
npm run play
```

开发编辑器与内部玩家测试使用 `npm run dev`。在终端显示的本机地址下打开 `/editor/` 或 `/game/?campaign=internal`。内测设置可以关闭体力限制、任选关卡，并导出原始事件或测试摘要。正式玩家包只包含正式静态游戏。模拟广告在开发模式提供，正式网页广告场景会提示当前不可用。

可选管理后台及数据库部署方法见上一版部署文档。运行后端测试需要 `npm run api:install`。真实 PostgreSQL 集成测试另需测试库环境变量，详见后端 README。历史百关证明、500 张美术源文件、后台、求解器和编辑器均在完整工程保留。

## 验收资料

- [32 项验收及已知限制](acceptance.md)
- [移动端、性能及资源体积](performance.md)
- [本地存档、断网与版本升级](save-offline.md)
- [微信小游戏移植方案](wechat.md)
- [逐关数据、证明指纹、六色计数及重放](hundred.json)
- [全量自动化与构建](regression.md)
- [Git 版本及改动](changes.md)

完整 ZIP 的 `git-history` 目录包含项目历史和本次提交清单，`MANIFEST.sha256` 包含交付文件摘要。
