import assert from 'node:assert/strict';
import {readFile,writeFile} from 'node:fs/promises';
const dir='docs/cartoon-gallery-full/';
const load=async name=>JSON.parse(await readFile(dir+name,'utf8'));
const art=JSON.parse(await readFile('assets/cartoon-gallery/catalog.json','utf8'));
const q=await load('quality.json'),browser=await load('browser.json'),combined=await load('combined-browser.json');
assert.ok(combined.accepted && combined.cartoonCards===100 && combined.originalEditorPngMatches);
const tests=await readFile(dir+'tests.log','utf8'),count=s=>Number(tests.match(new RegExp('(?:ℹ|#) '+s+' (\\d+)'))?.[1]);
assert.ok(browser.accepted&&count('pass')===count('tests')&&count('fail')===0&&count('skipped')===0);
const bytes=n=>n.toLocaleString('en-US');
const mib=n=>(n/1048576).toFixed(2);
const ranges=Object.groupBy(art.animals,a=>a.category);
const categories=Object.entries(ranges).map(([name,rows])=>`| ${name} | ${rows.length} | ${bytes(rows.reduce((s,a)=>s+a.assets.collection.bytes+a.assets.silhouette.bytes,0))} |`).join('\n');
const diff=q.animals.reduce((s,a)=>s+a.alphaDifferences,0),rgb=q.animals.reduce((s,a)=>s+a.visibleRgbDifferences,0);
const readme=`# 动物捕捉器 · 百种动物卡通图鉴

解压交付包后，双击 **project/assets/cartoon-gallery/gallery.html** 可以离线浏览全部立绘与剪影。支持按名称或编号搜索、按四类动物筛选，点击图片可看大图。整套总览与四张分类图在同目录的 **sheets/**。开发工程路径对应 **assets/cartoon-gallery/**。

## 玩游戏

在安装了 Node.js 22.12 或更新版本的 Windows 电脑上双击 **START-GAME.cmd**，打开终端显示的本机地址。公开玩家构建位于 **player/**，也可放到静态网页托管目录。游戏使用本地存档，部署至原来源时可以继承已有收藏；新端口或其他浏览器有独立存档。

正式玩家包沿用原版百关。独立的队列优化工作树继续使用原有数据。需要试玩阶段一前十关队列与高清图鉴的组合时，可在本工程单独运行 \`npm run build:gallery\`，输出 **gallery-dist/**。这两个版本的关卡、通关证明和版本序号分别校验。

需要完整 Git 工作目录时，可以从包内的 **git-history/project.bundle** 克隆分支 **art/cartoon-gallery-full**，其中保留项目提交历史。普通试玩只需 player 目录和本机静态文件服务。

## 美术资源

| 分类 | 动物数 | 立绘与剪影 WebP 字节 |
| --- | ---: | ---: |
${categories}

每种动物的目录名就是既有 animalId。**catalog.json** 收录 100 个 ID、名称、图鉴编号、分类、图片位置、尺寸与 SHA-256。**production.json** 记录内置 OpenAI ImageGen 的共同风格说明和逐只创作描述。原始透明 PNG、定尺寸立绘 PNG 和剪影 PNG 留在研发工程中，仅两个实际使用的无损 WebP 进入玩家端。**manifest.json** 保存首批 8 种已确认样张的原始索引。没有使用外部图库。

## 素材与资源体积实测

- 100 对成品均为 512×512，逐像素比较了 ${bytes(100*512*512)} 个位置。透明度不匹配 ${diff} 个位置，立绘从 PNG 到 WebP 的可见 RGB 差异 ${rgb} 个位置。剪影直接沿用对应立绘的 alpha，并统一着色。
- 图鉴 200 张 WebP 合计 ${bytes(q.newArtBytes)} 字节（${mib(q.newArtBytes)} MiB）。此前 200 张像素图鉴图合计 ${bytes(q.oldGalleryAssetBytes)} 字节。完整静态玩家包 ${bytes(q.playerBytes)} 字节（${mib(q.playerBytes)} MiB，归档压缩前）。详情见本目录的 **quality.json**。
- 原有 ${q.checkedOriginalPixelPngs} 张关卡素材与基线 Git 内容一致。逐关比对了动物 ID、关卡版本和内容指纹，并独立重放了正式版和阶段一试玩版的 100 条五槽无道具证明。逐关记录见 **replay.json**。39 个受保护文件哈希均匹配。

## 游戏与浏览器实测

Windows Chrome ${browser.browser}，390×844 模拟触控，补测 320×568。用真实关卡队列操作验证小鸡首次通关登场、同关重复通关、旧版收藏升级和离线刷新。四个分类的 100 张未解锁卡片均进入详情实际解码。已安装素材后切换分类，前九张卡片解码并经过两个绘制帧的十次采样中位数约为 ${browser.albumTiming.medianMs} 毫秒。原始操作记录和样本见 **browser.json**，截图见 **first-capture.png**、**mobile-album.png**、**mobile-detail.png**。实体手机与微信内置浏览器体验仍待实机复核。

## 自动化及复测

首次捕捉截图 **first-capture.png** 来自实际关卡操作，重复通关见 **browser-run.log**。为逐张核对所有彩色立绘的 SHA-256，还使用了一份独立的全收藏测试档，截图为 **full-collection-fixture.png**。包含编辑器的综合构建也在 Chrome 中验证了 100 张图鉴卡片和编辑器原始赤狐像素图的读取，见 **combined-browser.json**。

剪影总览在 **sheets/silhouettes.png**。美术复看时发现羊驼头顶带有浅色背景残影，已通过 ImageGen 重新提取透明立绘，并重新生成对应剪影和资源指纹。

全部 ${count('tests')} 项自动化测试通过，失败及跳过均为 0。编辑器、正式静态玩家端及队列试玩版均已完成生产构建。详细输出见本目录下的运行日志。常规构建直接使用随工程提供的图像，无需重新生成美术。

\`\`\`sh
npm ci
npm test
npm run verify:protected
npm run build
npm run build:player
npm run build:gallery
node scripts/cartoon-gallery/quality.mjs
node scripts/cartoon-gallery/combined-browser.mjs
node scripts/cartoon-gallery/browser.mjs "<升级前正式玩家包目录>"
\`\`\`

图像逐像素复核需要 FFmpeg，实际浏览器回归使用本机 Chrome。仅重新导出派生 WebP 时运行 \`node scripts/cartoon-gallery/prepare.mjs\`，生成审阅页和总览使用 \`node scripts/cartoon-gallery/atlas.mjs\`。\n`;
await writeFile(dir+'README.md',readme);
