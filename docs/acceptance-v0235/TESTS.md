# 自动化与构建报告

实际 Windows 11（10.0.26200）、Node v24.22.0、npm 11.19.1。所有命令原始输出与UTC起止时间位于 `baseline/commands.json`、`final/commands.json`，不以预期数量代替实际结果。

## 开发前基线

在任何新功能开发前，npm ci、原283项测试、生产构建、39个受保护文件、30关、手动31关、A/B/C、原浏览器通关记录全部通过。Git从正式版完整克隆，未重新初始化历史。

初次克隆继承系统autocrlf，导致字节哈希测试失败。设置本仓库 `core.autocrlf=false` 并从原提交恢复工作区字节后基线全部通过。原失败日志保留于 baseline/initial-checkout-*。新增`.gitattributes`禁止自动换行；既有被修改文本文件继续保留其原始换行格式。

## 最终全量

| 命令 | 实际结果 |
|---|---|
|npm ci|退出0，53包安装，审计0漏洞|
|npm test|343测试，343通过，0失败，0取消，0跳过|
|npm run build|vue-tsc通过，Vite生产构建通过，独立analysis.worker产物生成|
|npm run verify:protected|39/39 SHA-256一致|
|npm run verify:levels|原30关全部求解成功|
|npm run verify:manual|手动31关，原59步合法重放|
|npm run verify:bonds|A62/B60/C57步求解及重放通过|
|node scripts/verify-browser-bonds.mjs|既有真实浏览器混合绑定57步记录与保护引擎一致|
|npm run verify:analysis|34报告、1652帧、3619可解分支变体、1500模拟路径全部验证|
|npm run verify:browser-analysis|58实际UI帧及10份真实下载报告独立复算完全一致，草稿与玩家存档不变|
|npm run analyze:samples|原30关快速+4样例深度已实际生成；四深度报告重复运行完全相同|

17个既有测试文件的SHA与V0.23.4提交完全一致，见 test-integrity.json。新增60项：analysis-engine 33项，analysis-score-session 25项，analysis-readonly 2项。涵盖唯一/多解/死局/立即失败/未知、绑定去重与发起列、缓存预算、策略种子、占用指标、评分边界、权重、取消与迟到Worker事件、IndexedDB信封/修订不变及玩家存储禁止访问。

最后重新安装时，仍运行的开发服务占用esbuild.exe导致一次EPERM，保留 `install-locked-attempt/`。停止该服务后再次npm ci及后续全部命令成功。npm提示esbuild安装脚本许可清单的警告已保留原日志，实际类型检查及构建成功，没有通过删除测试或修改断言解决问题。

浏览器发现步骤输入需失焦才生效，改为input事件并重测所有58步，随后执行最终全量343项与生产构建。正式交付还验证Git bundle、ZIP CRC、包内逐文件SHA及受保护文件字节。

保留既有源文件CRLF后又执行了一次生产构建并成功。全文件字节相等的附加检查因HTML换行变化未成立；7个JS/CSS/Worker内容寻址产物名称完全不变，详见 final/build-byte-preservation.json。生产版额外下载报告也独立复算一致，见 production-report-verification.json。

最终CRLF源构建的HTML已再次通过真实浏览器启动、深度Worker与第13步引擎状态核对；截图production-final.jpg、记录production-final.json，控制台无错误。
