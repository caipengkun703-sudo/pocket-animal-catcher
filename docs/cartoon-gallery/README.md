# 动物图鉴卡通立绘 · 首批美术评审

直接打开交付包中的 `art/preview.html`，可在八种动物的彩色立绘与剪影之间切换。统一总览为 `art/overview.png`。游戏内使用的首捕、图鉴列表、动物详情截图分别是 `acceptance/first-capture.png`、`mobile-album.png`、`mobile-detail.png`。

## 本地试玩

解压到同一目录。在装有 Node.js 22.12 或更新版本的 Windows 电脑上双击 `START-GAME.cmd`，终端显示地址后打开 `http://127.0.0.1:8252/play/`。保持窗口开启即可试玩，关闭窗口即可停止服务。这个包只需要静态文件服务，游戏、存档与图鉴都在本地运行。其他电脑也可将 `player/` 放在标准静态网页托管目录。新端口会有独立的浏览器存档；在同一来源更新游戏时将沿用已有收藏。

进入「我的动物图鉴」可检查八种动物的未解锁剪影与条件。首次通关第 001 关会展示小鸡立绘、名称和分类进度；「查看图鉴」会定位到其所属分类和卡片。再次通关显示常规结算。八种彩色立绘均可在独立美术预览查看，无需为了审图逐关解锁。

## 素材及来源

| 图鉴编号 | 名称 | 分类 | animalId |
| --- | --- | --- | --- |
| 001 | 小鸡 | 家养动物 | animal-domestic-001 |
| 007 | 小猪 | 家养动物 | animal-domestic-007 |
| 004 | 奶牛 | 家养动物 | animal-domestic-004 |
| 026 | 赤狐 | 森林动物 | animal-forest-001 |
| 035 | 大熊猫 | 森林动物 | animal-forest-010 |
| 051 | 狮子 | 草原动物 | animal-grassland-001 |
| 053 | 长颈鹿 | 草原动物 | animal-grassland-003 |
| 076 | 海豚 | 海洋动物 | animal-ocean-001 |

8 张原画由 OpenAI ImageGen 分别生成。统一光照与描边说明、逐只动物创作描述保存在 `art/production.json`。每个 animalId 子目录保留模型原始透明 PNG、512×512 的交付立绘与剪影 PNG，以及游戏使用的两张无损 WebP。立绘按完整透明轮廓等比放入方形画布，最长边 456 像素。剪影使用立绘的原始透明度和统一的深青灰色。预览卡片的浅色底仅用于展示。

`art/manifest.json` 包含图鉴编号、分类、动物 ID、原画尺寸、路径及 SHA-256。独立试玩包包含新的 16 张 WebP，其余 92 种沿用已有图鉴素材；编辑器的六色素材继续使用原目录。

## 工程及复测

基线为 V0.25.1 第一阶段提交 `4194c9a`。美术预览使用独立构建目标及独立的发布清单。提交信息与源代码补丁见交付包 `integration/`。若要在基线工程复现，请应用补丁，将 `art/` 复制为 `assets/cartoon-gallery/`，并准备 `docs/cartoon-gallery/` 作为验收输出目录。在工程根目录依次执行下列命令。

```sh
npm ci
npm test
npm run verify:protected
npm run build
npm run build:gallery
node scripts/cartoon-gallery/quality.mjs
node scripts/cartoon-gallery/browser.mjs "<V0.25.1 阶段一原版静态游戏目录>"
```

美术 WebP 已随包提供。仅在重新制作派生文件时运行 `node scripts/cartoon-gallery/prepare.mjs`，需要本机 Chrome 和带 libwebp 的 FFmpeg；准备交付清单后重新构建游戏。总览可由 `node scripts/cartoon-gallery/preview.mjs` 从真实素材生成。

## 验收记录

- 8 对成品共检查 2,097,152 个位置。PNG 和 WebP 的立绘、剪影之间透明度差异为 0；立绘从 PNG 无损编码到 WebP 后，可见 RGB 差异为 0。剪影的所有可见位置均为同一颜色。见 `acceptance/quality.json`。
- 100 份关卡数据与队列优化阶段一逐字节对比一致，关卡与动物映射一致，逐关五槽无道具通关证明重放成功。逐关结果见 `acceptance/replay.json`。开发工程中的 500 张旧像素 PNG 与基线 Git 文件内容一致。39 个受保护文件 SHA-256 全部通过。
- 856 项自动化测试全部通过，含新增 9 项；失败、跳过均为 0。编辑器生产构建、原玩家端生产构建和图鉴预览构建均成功。原始运行日志在 `acceptance/` 下。
- 新的 16 张 WebP 共 1,097,532 字节，替换的 16 张像素图鉴 PNG 共 42,386 字节。本地美术预览玩家包共 2,967,567 字节（316 个文件，压缩归档前）。PNG 原稿与美术审阅页单独交付，玩家端只加载游戏使用的素材。
- 浏览器验收采用 Windows Chrome，390×844 模拟触控，并检查 320×568 下的横向布局。类别切换耗时、浏览器版本和实际操作检查见 `acceptance/browser.json`。采样在素材已本地安装后执行，包含前九张卡片图像解码与两个绘制帧；实际手机和微信浏览器性能仍待实机验证。

本次为首批美术样例，下一批制作等待策划确认。
