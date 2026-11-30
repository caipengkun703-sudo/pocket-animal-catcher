# V0.23.8 启动与复测

使用 Node.js 22.12 或更高版本。在解压后的项目根目录运行 `npm ci`、`npm run dev`，打开终端给出的地址。包内也提供预构建的 `dist/`，可以用 Python 启动静态预览：

```sh
python -m http.server 5268 --bind 127.0.0.1 --directory dist
```

| 路径 | 内容和存储 |
|---|---|
| `/`、`/game/?campaign=expert100-v2` | 现行百关。沿用原百关玩家、收藏和运营存档。不同端口使用不同浏览器存储空间。 |
| `/game/?campaign=internal` | 同一组百关，独立测试身份和数据库。设置中可配置体力、模拟广告、教学及任选关卡。 |
| `/game/?campaign=expert100` | 上一版百关，保留此前兼容入口和冻结会话的恢复机制。 |
| `/game/`、`/editor/` | 策划本地运营目录、可视化编辑器，独立于百关预置目录。 |

首次游玩可以在首页选择「开始教学」或「跳过教学」。设置中的「重新体验教学」可以重新选择课程。已通过的课程按本机正式或内测空间分别保存，刷新会从当前未完成课程的开局继续。

## 内部玩家测试

从正式游戏设置的「测试与数据」进入，或使用上表的直接地址。设置会显示当前四个选项，点击「应用内测选项」保存后重新载入。默认关闭内测体力限制，开启模拟广告、互动教学和任选关卡。在任选模式点击某一关，仅实际通关的动物会计入内测收藏。已开始的会话沿用开始时的准入与扣费条件。

「导出内测存档」保存配置、运营状态、玩家收藏及教学进度。行为数据使用同页的 JSON 或 CSV 按钮单独导出。「重置测试玩家存档」需要二次确认，删除内测运营与收藏记录、教学进度及本机内测行为数据，保留测试选项。玩家备份、访问权限及百关发布数据分属不同存储。请在同一源地址验证升级，在独立浏览器配置中执行验收脚本。

## 命令

```sh
npm test
npm run verify:protected
npm run difficulty:verify
python scripts/v0238/verify-content.py
npm run verify:levels
npm run verify:manual
npm run verify:bonds
npm run verify:analysis
npm run build
npm run preview -- --port 5268 --strictPort
```

另开一个 PowerShell 终端运行浏览器验收。脚本使用 Playwright 和已安装的 Chrome，每次创建临时浏览器配置。

```powershell
$env:GAME_ORIGIN='http://127.0.0.1:5268'
npm run v0238:tutorial
npm run v0238:internal
npm run v0238:analytics
node scripts/v0238/rewards-browser.mjs
node scripts/v0238/rapid-bonds-browser.mjs
node scripts/v0238/rapid-level-browser.mjs
npm run v0238:mobile
$env:GAME_REPORT_DIR='docs/v0238/compatibility'
node scripts/difficulty-v2/browser.mjs
$env:EDITOR_URL='http://127.0.0.1:5268/editor/'
$env:NATIVE_REPORT_DIR='docs/v0238/native'
npm run verify:native-browser
$env:HD_REPORT_DIR='docs/v0238/hd'
npm run verify:hd-browser
```

使用 `git clone -b release/v0238 git-history/project.bundle restored-project` 从交付 ZIP 恢复源码与完整 Git 历史。该包的提交号在 `git-history/source.json`，相对于百关 V2 的修改清单在 `git-history/changes.txt`，逐文件摘要在 `MANIFEST.sha256`。
