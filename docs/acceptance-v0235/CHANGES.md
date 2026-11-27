# 修改文件清单

基线：1a5f6db21a49cc7156b5ac5d21eee348ecf5f8b5（V0.23.4正式版）。完整逐文件清单见 modified-files.json，最终Git diff另存于git-history。

| 范围 | 变更与目的 |
|---|---|
|packages/analysis/index.mjs、index.d.mts、scoring.mjs|独立引擎调用、回放、压力、分支、可复现模拟和评分模块|
|editor/src/AnalysisWorkspace.vue、ReplayBoard.vue|独立分析界面、只读画布、控制器、曲线、评分、比较与导出|
|editor/src/analysis.worker.ts、analysis-session.mjs、analysis-session.d.mts|后台流式分析、取消及修订/任务令牌防过期|
|editor/src/App.vue、style.css|增加分析入口、数据与证明传入、分析布局及隐藏编辑控件|
|package.json、package-lock.json、editor/index.html、index.html|版本0.23.5与报告生成/验证命令；无新增依赖|
|.gitattributes|禁止Git跨平台自动换行，保护原始字节哈希|
|tests/analysis-*.mjs|60项新增测试及可达状态夹具；原17个测试文件完全未改|
|scripts/analyze-samples.mjs、verify-analysis.mjs、verify-browser-analysis.mjs|实际生成、引擎验证、浏览器下载证据复算|
|examples/analysis/|34份真实分析报告、索引SHA及小型夹具|
|docs/acceptance-v0235/、README.md、docs/README-v0234-final-history.md|验收证据、公式、运行说明、历史README|

未修改正式30关、共享核心、正式协议、已有生成器/求解器、游戏逻辑、存档协议和原样例。已有6个源/配置文件仅做局部改动，保留原换行格式。
