# 真实图片转换样例

源图为本任务使用图像生成工具创作的原创动物插画；非手写像素矩阵。完整提示词见 [provenance.json](provenance.json)。原始生成 PNG 均保留为 `original.png`；白兔仅转编码为JPEG（quality95、subsampling0），鹦鹉仅转编码为无损WebP，没有先绘制像素关卡冒充图片转换。

三个文件均通过编辑器上传、真实 Canvas 背景处理与缩放、六色量化，再点击“创建新关卡草稿”并从浏览器导出。

| 样例 | 输入 | 画布 | 背景处理 | 有效像素 | 各色0–5数量 |
| --- | --- | --- | --- | --- | --- |
| A 狐狸 | [透明PNG](A-fox/fox.png) | 28×28 | 仅透明度阈值80 | 555 | 36 / 127 / 226 / 17 / 110 / 39 |
| B 白兔 | [白底JPEG](B-rabbit/rabbit.jpg) | 28×28 | 白色边缘连通，容差44、阈值80 | 350 | 12 / 180 / 29 / 30 / 29 / 70 |
| C 鹦鹉 | [多色WebP](C-parrot/parrot.webp) | 32×32 | 吸管背景 #b4e1e5，边缘连通、容差45、阈值80 | 501 | 92 / 33 / 219 / 60 / 37 / 60 |

全部使用完整源范围、contain 等比缩放、自动提取六色、无手动替换。目标区间分别500–600、300–400、450–550。目标仅作提示和容量校验，不参与增删像素。

每个文件夹包含：

- `conversion.json`：可复现的实际转换参数、源图及草稿哈希。
- `parameters.json`：操作时从可见表单读取的原始记录；早期自定义尺寸输入与预设显示不同的问题已修复，实际取样边长以 `conversion.json.size` 为准。
- `statistics.json`：六色HEX、各色数量及有效总数。
- `converted.draft.json`：浏览器实际下载的转换草稿；球队列为空，不能直接试玩。
- `pixels.png`：按导出矩阵渲染的原始28/32像素图，透明像素对应-1。
- `preview.png`：同一矩阵最近邻放大20倍，未进行二次量化或手工改像素。
- `conversion-screen.jpg`：实际浏览器转换截图；狐狸另有最终修复版截图 `conversion-screen-final.jpg`。

![狐狸六色预览](A-fox/preview.png)
![白兔六色预览](B-rabbit/preview.png)
![鹦鹉六色预览](C-parrot/preview.png)

第31关使用A狐狸，保持这555个转换像素及调色板完全一致，见 [完整可玩关卡](../level-31/README.md)。
