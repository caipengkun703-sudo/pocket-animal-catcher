# 口袋动物捕捉 V1.2.0 · Stage4.1

**交付状态为待人工美术验收。** 本轮从旧版独立样例包恢复四组动物和两座浮岛。原画、剪影、像素画、浮岛及母版均保留原文件。图鉴扩展为七类，每类 30 张卡片。未进入 Stage4.2。

## 开始预览

完整解压后用浏览器打开 [index.html](index.html)，无需联网或安装依赖。手机浏览器需能读取整个已解压目录的相对路径。单独发送 HTML 或在压缩包内直接打开会缺少关联资源。

1. 在分类栏左右滑动后点选分类，或用两侧箭头切换。三列卡片可向下滚动至第十行。点击卡片查看详情。
2. 电脑右侧、手机底部的「样例与浮岛」提供四组样例和两座场景入口。详情支持切换原画、剪影和像素画，也可改变预览卡片的解锁状态。场景可看空岛或搭配动物。
3. 预览进度可以切换全部未解锁、演示进度、全部解锁。默认 91 / 210 是为了同时查看已解锁和未解锁卡片而设的演示值。进度只在当前页面内存中生效，刷新即重置。样例的原画可从验收入口直接查看，即使图鉴卡片暂时显示为未解锁。
4. 标有「占位」的 76 张卡片在所有模式下仅展示已有原生像素图，详情也标明待制作。没有为它们创建原画或剪影文件。

[新旧图鉴对照页](review.html) · [风格对照图](previews/style-comparison.png) · [两座浮岛](previews/two-islands.png) · [卡片与详情合览](previews/sample-cards.png) · [全部屏幕预览](previews/index.html)

## 样例逐项验收

| 关卡 | 动物与资源 | 关卡原图 | 512 × 512 | 手机卡片 | 手机详情 | 状态 |
|---|---|---|---|---|---|---|
| 128 | 迅猛龙 N01 | [53 × 33](art/pixels/N01.png) | [原画](art/animals/N01-hd.png) · [剪影](art/animals/N01-shadow.png) | [已解锁](previews/card-128-hd.png) · [未解锁](previews/card-128-shadow.png) | [原画](previews/detail-128.png) · [剪影](previews/locked-128.png) | 待验收 |
| 149 | 猛犸象 N21 | [44 × 30](art/pixels/N21.png) | [原画](art/animals/N21-hd.png) · [剪影](art/animals/N21-shadow.png) | [已解锁](previews/card-149-hd.png) · [未解锁](previews/card-149-shadow.png) | [原画](previews/detail-149.png) · [剪影](previews/locked-149.png) | 待验收 |
| 152 | 蜜蜂 N23 | [37 × 31](art/pixels/N23.png) | [原画](art/animals/N23-hd.png) · [剪影](art/animals/N23-shadow.png) | [已解锁](previews/card-152-hd.png) · [未解锁](previews/card-152-shadow.png) | [原画](previews/detail-152.png) · [剪影](previews/locked-152.png) | 待验收 |
| 175 | 光明女神蝶 N45 | [45 × 29](art/pixels/N45.png) | [原画](art/animals/N45-hd.png) · [剪影](art/animals/N45-shadow.png) | [已解锁](previews/card-175-hd.png) · [未解锁](previews/card-175-shadow.png) | [原画](previews/detail-175.png) · [剪影](previews/locked-175.png) | 待验收 |

| 浮岛 | 原始展示图 | 空岛预览 | 动物搭配 | 状态 |
|---|---|---|---|---|
| 史前世界 | [透明 PNG](art/islands/prehistoric.png) | [空岛](previews/island-prehistoric.png) | [迅猛龙](previews/island-128.png) · [猛犸象](previews/island-149.png) | 待验收 |
| 昆虫王国 | [透明 PNG](art/islands/insect.png) | [空岛](previews/island-insect.png) | [蜜蜂](previews/island-152.png) · [光明女神蝶](previews/island-175.png) | 待验收 |

请重点确认四组动物的小卡辨识度与原画风格、两座浮岛的中心留白、分类栏触控和三列卡片的阅读体验。核验结果只说明文件与预览功能符合检查项，人工验收状态没有改变。

## 资源状态

| 分类 | 已验收 | 样例待验收 | 待制作 | 合计 |
|---|---:|---:|---:|---:|
| 家养动物 | 25 | 0 | 5 | 30 |
| 森林动物 | 25 | 0 | 5 | 30 |
| 草原动物 | 25 | 0 | 5 | 30 |
| 海洋动物 | 25 | 0 | 5 | 30 |
| 动物园 | 25 | 0 | 5 | 30 |
| 史前动物 | 3 | 2 | 25 | 30 |
| 昆虫王国 | 2 | 2 | 26 | 30 |
| 合计 | 130 | 4 | 76 | 210 |

[高清制作规范与人工检查要点](reports/art-spec.md) · [待制作的 76 种](gallery/to-create-76.csv) · [待审四组](gallery/pending-4.csv) · [80 组增量](gallery/stage4-80.csv) · [210 种总表](gallery/gallery-210.csv)

五份 gallery 清单原样复制自 animal-catcher-210-v1.2.0-final，包含 [按动物 ID 查询的原始索引](gallery/index.json)。清单所引用的历史路径属于各自源包。查阅本包实际文件和摘要请使用 [本次资源索引](art/manifest.json)。

## 核验记录与边界

- [资源技术报告](reports/assets.md) · [逐文件摘要及透明度结果](reports/asset-check.json)。4 组原件齐全，与 130 组已验收图鉴共同完成 134 组逐像素透明度检查，全部一致。
- [浏览器验证报告](reports/ui-check.md) · [原始检查数据](reports/preview-check.json)。截图来自本地离线浏览器的模拟尺寸，未进行本轮 iOS、安卓或微信真机验收。
- [冻结数据及生产目录保护记录](reports/guard.json) · [冻结包复验日志](reports/frozen-replay.txt)。未改动正式工程、关卡、难度、存档、体力、道具、广告、排行榜。未接入生产，未上传、提审或发布。
- [交付文件 SHA-256](SHA256SUMS.txt) 覆盖除清单自身以外的交付文件。完整解压后可选用 Python 3 运行 `python verify.py` 检查文件完整性。预览无需运行脚本。
