# 编辑器 V0.23.2.1

在项目根目录运行 `npm ci --include=dev`、`npm run dev`，打开 http://127.0.0.1:5173/editor/。

本次在已有工作台内修复图片导入、裁剪、背景连通处理、调色板及草稿应用流程。完整启动、操作与数据说明见[根README](../README.md)；真实浏览器记录和196项测试报告见[验收报告](../docs/acceptance/README.md)。

`App.vue`管理唯一已应用草稿状态；`ImageImporter.vue`的图片工作区是临时状态，只有“创建新关卡草稿”或确认“应用至当前草稿”才提交。`image-workflow.ts`验证结果并复制关卡内容，移除旧队列/参考路径。`image-geometry.ts`提供预览叠框与转换共用的源取样计划。正式协议与核心包未修改。

Windows本地验收完成，Linux实机验收未执行。此说明不代表全平台已正式验收通过。
