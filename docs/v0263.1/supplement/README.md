# 口袋动物捕捉 V0.26.3.1 补充验收

本次交付将首页三个操作移到动物展示框外，并将最终失败弹窗精简为两个操作。两端继续使用版本号 V0.26.3.1，上一交付提交为 `da38c951aeb37a955c2a85ee6aa791f219dcfb30`。

本机微信开发者工具导入 `D:/AnimalCatcher/v0263.1-ui/wechat-minigame/dist`。解压完整版后可直接导入 `wechat-dist/`，或扫码打开 `preview/animal-catcher-preview.jpg`。静态网页在 `player-web/`，可从该目录运行 `python -m http.server 8080` 后在本机浏览器访问。手机扫码、实际胶囊位置与触感待策划真机验收。

## 首页

展示框按标题和立绘收紧。主按钮在框下与框等宽，续玩时沿用已有进度。关卡选择与我的动物在下一排，保持等宽等高。首屏的体力、书本和设置保留原位置。截图使用最近收集到黑熊的隔离存档，以便前后显示同一幅原立绘。

| 玩家端 | 首页对比 | 失败弹窗对比 |
| --- | --- | --- |
| 微信小游戏 | [修改前后](ui/comparison-wechat-home-390.png) | [修改前后](ui/comparison-wechat-loss-390.png) |
| 网页版 | [修改前后](ui/comparison-web-home-390.png) | [修改前后](ui/comparison-web-loss-390.png) |

在 320×568、390×844、430×932 三档视口逐项核对。两个版本的顶部三个控件坐标相同，各档的展示框与按钮均有间距。原图涵盖首页、挑战中和放弃救援后的最终失败状态，36 张图片及操作记录可按尺寸查阅。[截图索引](ui/index.json)

## 最终失败与体力

第 6 关“浣熊”在新手保护范围外。在正式构建中触摸第 3、3、3、4、2、1、1 列的球，再选择放弃救援，进入最终失败弹窗。网页与微信均只显示“重新挑战”和“返回首页”，两按钮等宽等高，整体水平居中。两端 390 宽视口分别重试同关，再次失败后返回首页并重新打开。两次挑战的会话 ID 不同，各产生一笔 −1 体力记录，余额依次为 5、4、3，重开仍为 3。[网页逐步记录](ui/after/web-390.json) · [微信逐步记录](ui/after/wechat-390.json)

上述微信操作在 Windows Chrome 158.0.8127.107 的离线 Canvas 宿主中执行交付的小游戏代码并模拟微信接口。网页版使用同版 Chrome 实际运行静态玩家包。微信开发者工具已为正式构建和独立测试构建生成预览码。[正式构建回执核验](preview-sizes.json)

## 回归结果

| 项目 | 实际结果 |
| --- | --- |
| 根工程测试 | [1,104/1,104 通过](tests.log)，跳过 0 项 |
| 微信专项 / 旧存档迁移专项 | [91/91](wechat-tests.log) / [72/72](migration-tests.log)，和根工程有重叠 |
| 100 关五槽无道具无救援回放 | [100/100 通关](campaign-replay.json)，4,698 步，54,184 个像素 |
| 静态、动态绑定 | [固定种子 10,000 局](visibility-audit.json)，未发现非法绑定 |
| 实际触控通关 | [第 1、6、10、25、50、75、100 关](play/summary.json)，共 354 步 |
| 并行动画与音频 | [动画事件检查](motion-audit.json)及[微信构建浏览器播放记录](audio/player-playback.json) |
| 图鉴与核心数据 | [100 关指纹、200 张图鉴图片和 18 个音频文件](brand-and-assets.json)与原发布数据一致，[39 个受保护文件](protected.log)哈希一致 |
| 网页与编辑器生产构建 | [玩家包](web-build.log)、[编辑器](editor-build.log)均成功 |
| 微信生产构建 | [构建记录](wechat-build.log)及[微信开发者工具预览](devtools-preview.log) |

## 重现本次界面验收

在仓库根目录安装依赖，构建两份待比较工程的网页玩家包和微信正式包。使用 Chrome、Playwright 及带 Pillow 的 Python，在本次工程根目录运行以下命令。将第一条命令中的目录换成旧版工程路径。测试运行在隔离存档内。

```powershell
node scripts/v0263.1/supplement-gameplay.mjs before D:/AnimalCatcher/v0263.1
node scripts/v0263.1/supplement-gameplay.mjs after .
python scripts/v0263.1/supplement-ui-index.py
```
