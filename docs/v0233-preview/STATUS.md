# V0.23.3 开发预览（未验收）
基线：用户上传的 animal-catcher-v0232-final(1).zip，内部版本 0.23.2+fix.1。用户明确允许在 Linux 依赖问题未解决时先开发源码、后统一验证。原始 ZIP 未修改。

## 修改文件
- editor/src/queue-edit.mjs：不可变队列操作、ID/绑定保护、合法容量校验。
- editor/src/queue-edit.d.mts：操作类型声明。
- editor/src/QueueEditor.vue：四列工作区、六色容量统计、拖放及替代按钮、属性及拆分合并工具。
- editor/src/App.vue：接入既有 edit/history/save/Worker，覆盖确认、求解后导出门槛、未验证调试试玩标记。
- tests/queue-edit.test.mjs：7 项新增测试。
- examples/level-31-manual/：重排样例和共享引擎证明。
- docs/v0233-preview/、README.md：本次状态说明。

## 实际验证
- 新增队列测试：7/7 通过。
- npm test：123通过、7个测试文件加载失败（缺少 TypeScript、fake-indexeddb 等依赖）。并非原196项完整回归通过。
- npm run verify:protected：39/39 一致。
- npm run build：失败，vue-tsc not found（退出127）。未完成 Vue 类型检查、编译、浏览器运行。
- 手动编排样例：555像素、62球、59步，共享引擎求解并重放通过；不是新版浏览器实际试玩。

## 24条验收状态
1–4、6–9、12–18：源码已接入，部分核心逻辑有测试，浏览器行为未验收。
5、10、11：队列操作单元测试通过，浏览器待验收。
19：样例已生成，采用程序调用与手动界面共用的操作模块；尚未通过可视化操作生成。
20：共享引擎验证通过，实际独立试玩待验收。
21：未通过完整回归。
22：新增7项测试通过；更多端到端覆盖待补。
23：失败，缺构建依赖。
24：通过，39文件全部一致。

## Windows 验证
在工程根目录运行 npm ci、npm test、npm run verify:protected、npm run build、npm run dev。打开编辑器，导入 examples/level-31-manual/level.draft.json，进入捕捉球队列工作区，逐项执行24条验收。若发现编译或行为错误，先修复，再重新验证。不要把旧版本报告或截图作为 V0.23.3 的证明。预览包不含 node_modules、旧 dist、旧交付文件清单；历史报告仍保留，仅作为基线参考。未进入 V0.23.4。
