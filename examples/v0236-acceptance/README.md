# 临时验收资源（不自动发布）

`level-1.json` 至 `level-4.json` 是 9 像素的小型合法测试夹具，用于快速验证目录与收藏。前3关可启用，关联森林赤狐与家养家兔；第1和第3关指向同一动物，第4关停用。

`parallel-2/3/5*.json` 验证边缘逐层暴露、等待恢复、2/3/5条球动画并行和静态绑定；`same-color.json` 验证两个同色球的独占像素归属；`loss.json` 是可解但允许选择错误导致失败的夹具。它们是明确标识的测试矩阵，不冒充图片转换或正式运营动物关卡。

`test-release.json` 是初始测试目录；`browser-release.json` 和 `browser-final-test-release.json` 是实际 UI 导出的完整包（含图鉴素材及证明）；`archived-test-release.json` 是测试完成后归档已使用关卡、清除启用列表的结果。

狐狸上传素材复用 `examples/image-import/A-fox/fox.png`，来源为项目历史验收生成的原创插画，详见 `examples/image-import/provenance.json`。另有一次从历史狐狸完整像素生成图鉴和剪影；真实浏览器导出包保留对应图片。

这些发布包不含玩家记录。记录位于 `docs/acceptance-v0236/browser/player-records.json`，用于证实首次/道具/重复通关、失败和试玩隔离。生产默认目录为空；请勿把测试目录当成运营关卡。
