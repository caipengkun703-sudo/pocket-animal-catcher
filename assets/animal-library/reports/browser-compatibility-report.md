# 浏览器图片导入实际记录复核

结果：**PASSED**；24 项中的 24 项通过；全局检查 6/6 通过。

复核时间：2026-11-28T16:06:54.387796+00:00。Python 3.12.0 / Pillow 12.1.1。

本报告复核浏览器实际操作保存的记录，不代替实际操作。Pillow 解码源 PNG 后，逐格重建浏览器 JSON 中的颜色与透明度；导入及编辑撤销后生成队列两个阶段均与原图逐像素一致。

| 动物 | 规格 | 有效像素 | 实际生成球数 | 逐像素/容量/绘制撤销重做记录 |
| --- | --- | ---: | ---: | --- |
| 奶牛 | small | 339 | 37 | PASSED |
| 奶牛 | medium | 467 | 47 | PASSED |
| 奶牛 | large | 549 | 55 | PASSED |
| 小猪 | small | 393 | 46 | PASSED |
| 小猪 | medium | 500 | 55 | PASSED |
| 小猪 | large | 588 | 65 | PASSED |
| 赤狐 | small | 373 | 43 | PASSED |
| 赤狐 | medium | 494 | 50 | PASSED |
| 赤狐 | large | 597 | 60 | PASSED |
| 大熊猫 | small | 354 | 39 | PASSED |
| 大熊猫 | medium | 496 | 49 | PASSED |
| 大熊猫 | large | 588 | 59 | PASSED |
| 狮子 | small | 348 | 41 | PASSED |
| 狮子 | medium | 484 | 54 | PASSED |
| 狮子 | large | 574 | 52 | PASSED |
| 长颈鹿 | small | 341 | 41 | PASSED |
| 长颈鹿 | medium | 448 | 52 | PASSED |
| 长颈鹿 | large | 525 | 56 | PASSED |
| 海豚 | small | 305 | 34 | PASSED |
| 海豚 | medium | 421 | 46 | PASSED |
| 海豚 | large | 512 | 50 | PASSED |
| 小丑鱼 | small | 350 | 40 | PASSED |
| 小丑鱼 | medium | 495 | 50 | PASSED |
| 小丑鱼 | large | 586 | 55 | PASSED |

全局检查：

- eightAnimalsTwentyFourVariants: PASS
- exactAnimalVariantSet: PASS
- refreshFlagRecorded: PASS
- refreshDeepEqualToLastGenerated: PASS
- allTwentyFourDraftIdsUnique: PASS
- sourceEvidenceUnmodified: PASS

证据与边界：

- 原始 `browser/import-records.json`、`refresh-record.json`、截图和 AX 状态均保留原文；文件 SHA-256 已列于 JSON 报告，复核前后完全一致。
- 24 个独立草稿 ID 和 8 动物 × S/M/L 的组合集合全部核对。
- 刷新恢复针对最后一张小丑鱼 L 草稿：对整个关卡对象做深比较，不仅依赖 sameAsLastGenerated 标记。
- 绘制、撤销、重做依赖真实操作记录中的标记；同时验证这些操作完成后的画布与源 PNG 一致。本脚本不重新操作浏览器。
- 不要求浏览器队列与算法测试队列排列相同；不同关卡编号可影响生成结果，逐色容量必须守恒。
- 容量守恒不等于关卡可解，本轮没有自动发布正式关卡。
