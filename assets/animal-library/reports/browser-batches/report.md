# 第二阶段实际浏览器证据复核

结果：**PASSED**。导入记录 12/12，预览场景 10/10，全局检查 12/12 通过。

覆盖范围严格限定为小猫、猫头鹰、非洲象、海龟各 S/M/L，共 12 次实际浏览器导入。画笔、撤销和重做只在小猫 S 执行；刷新恢复只在海龟 L 执行。其余 11 个绘制标记为 false，表示未执行，不记为已通过的绘制测试。

本脚本读取真实 CUA 操作存档，解码源 PNG 并与浏览器导入及生成队列后 JSON 逐格对比。它不重新操作浏览器，也不把目录显示 100 种扩张为 100 种逐一浏览器导入。

| 动物 | 规格 | 像素 | 捕捉球 | 像素/六色/容量 | 绘制撤销重做 |
| --- | --- | ---: | ---: | --- | --- |
| 小猫 | small | 364 | 41 | PASSED | 实际执行 |
| 小猫 | medium | 493 | 53 | PASSED | 未执行 |
| 小猫 | large | 592 | 59 | PASSED | 未执行 |
| 猫头鹰 | small | 378 | 42 | PASSED | 未执行 |
| 猫头鹰 | medium | 462 | 53 | PASSED | 未执行 |
| 猫头鹰 | large | 550 | 58 | PASSED | 未执行 |
| 非洲象 | small | 385 | 43 | PASSED | 未执行 |
| 非洲象 | medium | 489 | 62 | PASSED | 未执行 |
| 非洲象 | large | 579 | 68 | PASSED | 未执行 |
| 海龟 | small | 348 | 38 | PASSED | 未执行 |
| 海龟 | medium | 494 | 54 | PASSED | 未执行 |
| 海龟 | large | 564 | 54 | PASSED | 未执行 |

预览页检查：

- all 100 animals: PASSED
- domestic filter: PASSED
- forest filter: PASSED
- grassland filter: PASSED
- ocean filter: PASSED
- name search turtle: PASSED
- S · 22×22: PASSED
- M · 26×26: PASSED
- L · 28×28: PASSED
- issues filter zero: PASSED

数据及证据检查：

- exactFourAnimalsTwelveVariants: PASS
- explicitActualBrowserImportFlags: PASS
- twelveUniqueDraftIds: PASS
- onePaintingUndoRedoCase: PASS
- refreshActuallyRecorded: PASS
- refreshDeepEqualLastTurtleLarge: PASS
- manifest100AndFourCategoriesOf25: PASS
- previewActualBrowserFlag: PASS
- tenDistinctPreviewScenarios: PASS
- downloadNameMatchesEvidence: PASS
- downloadBytesExactlyEqualTurtleLarge: PASS
- sourceEvidenceUnmodified: PASS

预览记录中的有效像素、六色 HEX、逐色像素数和占比、最小色差、原生尺寸、图鉴及剪影尺寸均与对应元数据比较；四分类各 25 种、搜索结果 1 项、不合格筛选 0 项与最终目录一致。

实际浏览器下载的海龟 L PNG SHA-256：`3b7f3865c3520190d3ab804b1b5187bb36264d351f80d4390a7acab871e508d7`。与源文件字节完全一致。

原始 JSON、AX 文本、截图及下载文件保持不变，复核前后 SHA-256 一致，详见 verification.json。12 个草稿 ID 独立；刷新后的整个海龟 L 关卡对象与最后生成记录做深比较。队列排列不与其他编号的算法样例强行比较，只校验逐色容量守恒。

素材导入正确和容量守恒不代表已证明关卡可解。本轮没有发布正式关卡。
