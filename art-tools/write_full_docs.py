"""Write delivery documentation from executed report files, never assumed results."""
from pathlib import Path
import json, shutil
ROOT=Path(__file__).resolve().parent.parent/'assets'/'animal-library'
def read(p):return json.loads((ROOT/p).read_text(encoding='utf-8-sig'))
quality=read('quality-report.json');manifest=read('manifest.json')
assert quality['summary']['passed'] and quality['summary']['readyAnimals']==100
native=[v for a in quality['animals'] for k,v in a['variants'].items() if k in ['small','medium','large']]
minimum=min(v['minDeltaE00'] for v in native)
share=min(c['percentage'] for v in native for c in v['palette'])
archive=ROOT/'reports'/'stage1'/'README.md'
if not archive.exists():shutil.copy2(ROOT/'README.md',archive)
text=f'''# 动物捕捉器高对比度像素素材库 v1

对应V0.23.7.1美术任务。第一阶段8种样例的风格已获用户“风格可以”确认；此后按四类各23种完成剩余92种。本库现有100种动物、300张原生关卡素材、100张图鉴展示图及100张剪影，共500张核心PNG。第一阶段40张核心PNG保留不变，历史验收资料在`reports/stage1/`与`reports/browser/`。

这是独立美术素材包。没有替换游戏现有图鉴素材，没有生成或发布正式关卡，没有修改共享引擎、协议、历史30关、运营规则或玩家存档。

## 预览及索引

直接双击`animal-library-preview.html`。页面支持四类筛选、名称/编号/ID搜索、S/M/L、原生与最近邻放大预览、色板/数量/占比/色差、图鉴、剪影及单图下载。`manifest-data.js`提供目录，`quality-data.js`提供最近一次实测结果；缺少检测记录显示待检测，失败显示需修复。无网络资源依赖，请保留整个目录结构。修改PNG后需重新运行质检并刷新页面。

需要本地服务时，从本目录执行`python -m http.server 5199 --bind 127.0.0.1`，打开`http://127.0.0.1:5199/animal-library-preview.html`。独立只读页面不会读写游戏存档。

动物名称、animalId、原分类及图鉴编号全部读取原资料库。四类各25种，映射见`animal-asset-index.csv`及`manifest.json`。四张分类总览在`contact-sheets/*-original.png`，全库总览为`contact-sheets/library-100.png`。

## 素材规格

| 文件 | 尺寸 | 有效像素 | 颜色 |
|---|---|---|---|
| small.png | 22×22 | 300–400 | 六色 |
| medium.png | 26×26 | 400–500 | 六色 |
| large.png | 28×28 | 500–600 | 六色 |
| collection.png | 512×512 | L版16倍最近邻放大，居中 | 六色 |
| silhouette.png | 512×512 | 与展示图完全相同的alpha轮廓 | 单色 |

原生图透明度仅0或255，无渐变或抗锯齿额外颜色。统一六色：`#101E36 #FFF5E1 #E58116 #8174D7 #1CC3AD #F93665`。全部原生PNG的最小两两CIEDE2000为**{minimum:.12f}**，所有图的最低单色占比为**{share:.4f}%**。使用sRGB→CIELAB D65，kL=kC=kH=1；透明像素不计色。

每张图的实际数量、颜色占比、15对色差及PNG散列写入`metadata.json`、`palette.json`；全库实测在`quality-report.json/csv`。另有400张L版灰度及红/绿/蓝色觉缺陷模拟图，以及分类模拟总览，不计入500张核心素材。

## 生产方式与来源

实际调用内置image_gen生成原创动物概念图，保留提示词、工具输出来源及PNG散列。第一阶段先生成参考再设计原生图；第二阶段以获确认的奶牛风格为基础，逐动物概念探索与原生绘制并行开展，**不宣称所有成品是概念图的逐像素转换**。

原生图由各物种的耳、角、吻、躯干、肢体、翅鳍和尾部几何组成，直接在22/26/28整数网格绘制，并对各尺寸轮廓、粗细及小细节调整。S/M不是L版机械缩放；没有随机补像素、填背景或只换色套用同一动物。绘制源代码、原始概念及各批目视复核/修复记录位于`art-tools/`。没有使用Emoji、现成图标或未经授权网络美术。

目录包含四批各23种的新产物记录，分类总览同时保留各类第一阶段的2种动物。代理已逐批查看动物轮廓和S/M/L总览；这不冒充策划或第三方的逐动物最终美术签收。

## 编辑器保真导入

1. 上传small/medium/large.png，目标画布分别设置为22/26/28，与源图相同。
2. 恢复原始范围，使用“等比例完整保留”，缩放100%，中心50%/50%，不再次裁剪。
3. 关闭“移除纯色背景”或选择“仅透明度阈值”；不要用白色背景去除动物的浅色身体。
4. 使用“自动提取六色”。六色索引可能重排，但每格RGB、透明像素和颜色集合应不变。使用当前关卡调色板会映射到当前颜色；手动换色也不属于保真导入。
5. 设置对应目标像素范围，核对统计后创建独立草稿，可再绘制、撤销/重做、生成捕捉球。

300张原生图已经过现有转换、草稿、队列生成代码的全量算法验证。实际浏览器覆盖第一阶段8种×3档24次，以及本阶段小猫、猫头鹰、非洲象、海龟×3档12次，共36次。新增12次包含真实上传、应用、队列生成、JSON读取；其中小猫S另做画笔撤销/重做，海龟L做刷新恢复。**没有把算法验证冒充300次浏览器上传。**

素材合格与捕捉球容量守恒不代表关卡可解。策划仍需编排队列、五槽无道具求解和试玩，正式发布门禁保持原样。

## 检查命令

从解压根目录执行：

```powershell
python -m pip install -r art-tools/requirements.txt
python -X utf8 art-tools/run_quality_tests.py
python -X utf8 art-tools/validate_library.py
node art-tools/verify_preview_static.mjs
python -X utf8 art-tools/verify_browser_records.py
python -X utf8 art-tools/verify_batch_browser_records.py
```

工具会读取包内原动物库快照。以上浏览器复核脚本读取已保存实际操作证据，不驱动浏览器、不伪造新操作。

在具有原V0.23.7工程及本地TypeScript依赖的工作树内，还可执行：

```powershell
node art-tools/verify_import_compatibility.mjs --expected-animals 100 --report assets/animal-library/reports/full/import-algorithm-report.json
```

素材包不包含完整游戏及node_modules；算法兼容性脚本依赖现有工程。全量质量检测、离线预览和浏览器记录复核可以独立运行。生成器属于美术源码；重新生成之前请先备份已确认素材。build_library.py已阻止用第一阶段脚本覆盖完整目录。

## 已知问题与边界

- 当前Canvas导入器在缩放/非整数裁剪时可能启用平滑重采样，导致颜色混合和像素变化。本轮保真验证使用原尺寸、完整范围；没有修改导入器。后续可单独评估显式“原生像素/最近邻”选项。
- 普通色差≥30不意味着色觉模拟下仍满足20。400张模拟图用于辅助人工检查，不能保证所有人的辨色表现；灰度图也可能有接近明度。
- 22—28格与较高有效像素要求使比例偏可爱、身体较紧凑；小细节经过省略。100种动物的最终美术采用仍由策划确认。
- 全库数值检测无不合格项。没有制作可玩关卡或自动替换图鉴资源。
- 修改manifest或metadata后须同步重建manifest-data.js；静态检查会拦截不一致。
- 浏览器自动化的URL策略阻止file://，因此实际交互验收使用本地HTTP；本地双击打开未通过工具实测，离线依赖已静态检查。没有尝试绕过策略，记录见reports/full/offline-browser-limit.json。

详见`reports/full/delivery.md`、`reports/browser-batches/report.md`、`reports/regression/`及各批`manual-review.md`/`fixes.json`。完成本素材库后停止，不进入新玩法或正式关卡制作。
'''
(ROOT/'README.md').write_text(text,encoding='utf8')
print('Wrote full library README from 100-animal measured quality report.')
