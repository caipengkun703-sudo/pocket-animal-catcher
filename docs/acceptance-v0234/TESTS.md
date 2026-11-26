# 自动化测试与构建

2026-11-26 Windows 11 (10.0.26200)，Node v24.22.0、npm 11.19.1。完整执行时间、耗时、退出码见 commands.json，均为0。原始输出保留，不截断或替换为人工结果。

| 命令 | 结果 | 日志 |
|---|---|---|
|npm ci|安装53包，审计0漏洞|npm-ci.log|
|npm test|283通过，0失败/取消/跳过/todo|npm-test.log|
|npm run build|vue-tsc及Vite7.3.8成功|npm-build.log|
|npm run verify:protected|39/39|npm-verify-protected.log|
|npm run verify:levels|30/30求解通过|npm-verify-levels.log|
|npm run verify:manual|原31关59步历史路径回归通过|npm-verify-manual.log|
|npm run verify:bonds|A62、B60、C57步求解及证明重放通过|npm-verify-bonds.log|
|node scripts/verify-browser-bonds.mjs|实际浏览器57步观察与引擎逐步一致|verify-browser-bonds.log|
|npm run dev -- --port 5194 --strictPort|启动成功，编辑器和游戏均HTTP200|server-health.json|
|npm run preview -- --port 4194 --strictPort|生产服务HTTP200且浏览器验收通过|server-health.json、production-smoke.json|

package.json与package-lock.json无需改动，npm ci按锁文件成功安装。原fake-indexeddb、vue-tsc及项目本地TypeScript已正确声明并实际使用。本次没有使用全局TypeScript或平台绝对路径补丁。

原V0.23.3的240项保留，预览版新增23项绑定规则及1项持久化后为264项。本次新增 tests/bond-acceptance.test.mjs 的19项，合计283。test-integrity.json证明原V0.23.3的14个测试/辅助文件及预览版全部16个测试/辅助文件逐字节未变。

新增覆盖：六类非法阈值原子回退；合法规则保持手动队列；索引/种子校验回退；前三关动态约束；首关已有超限容量拒绝；关闭动态不改变静态绑定；首关新增/修改/合并容量保护；后续关12上限不变；绑定与规则完整快照撤销重做；撤销重做后IndexedDB自动保存关闭重开；非法表单不写持久化；绑定修订使旧证明失效；过期Worker成功/错误不能复活证明；悬空引用正式导出拦截。

npm11对esbuild安装脚本输出allowScripts提醒，但平台二进制已就绪，实际构建成功。原始提醒保留于npm-ci.log。没有伪造脚本安装授权或隐藏失败。Linux、Firefox、Safari未在本次执行，不能从Windows结果推定其已验收。
