# 样例C本次实际浏览器证据

555有效像素、62球、两对静态绑定、25/50/70%动态阈值。原始样例数据保留于上一目录；本目录为本次真实UI导出与观察。

- exported.level.json / exported.draft.json：通过编辑器下载的正式关卡及草稿。
- solver.json：编辑器Worker显示的57步求解路径。
- playthrough.json：本次连续57次UI选球，每步before/after为可见DOM读取，均和共享引擎核对。
- one-free-slot.json：第4步后实际点击禁用绑定球，前后状态完全相同。
- refresh.json：保存刷新前后的完整关卡字段。
- roundtrip.json：正式导出与重新导入的完整内容，除新UUID与占用编号调整外一致。
- win-ax.txt：真实通关后的可访问性树。
- interrupted-first-four.json：等待期间会话中断的早先片段；不是完整通关证明，未计入57步最终运行。

截图在../../../docs/acceptance-v0234/。复核：项目根目录执行 `node scripts/verify-browser-bonds.mjs`。
