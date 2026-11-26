# 动物捕捉器 V0.23.4 — 开发预览版（未完成正式验收）

直接基于用户上传的 `animal-catcher-v0233-final.zip` 增量开发。V0.23.3 Windows 交付报告为 240 项测试及 24 项验收通过；本版 Linux 环境因缺失 npm 依赖无法复现全量测试及生产构建。经用户许可，先开发源码并运行可执行测试。**此包不是 Final。**

## 启动与验收

Node.js 22.12+；Windows 可使用 `npm.cmd`。解压后进入项目根目录：

```sh
npm ci
npm run dev
npm test
npm run build
npm run verify:protected
npm run verify:levels
npm run verify:manual
npm run verify:bonds
```

开发页面 `http://127.0.0.1:5173/editor/`。成功构建后才使用 `npm run preview`。不包含未更新的 V0.23.3 dist，不包含 node_modules。原版操作详见 [历史 README](docs/README-v0233-final-history.md)。

## 新增功能（源码实现，界面尚未实机验收）

- 捕捉球队列中启用绑定编辑模式，点击两颗不同列的未绑定球建立双向绑定；退出该模式恢复拖拽。支持定位、解除、确认后批量清除；连线随滚动和窗口变化更新，非法引用高亮。
- 队列操作复用现有绑定保护；绑定/规则变更经统一草稿修改接口，接入撤销重做、保存和 Worker 证明失效机制。
- 队列下方的规则面板展示像素、容量、开局可选颜色和绑定数量；支持关闭/启用动态绑定、预设、自定义阈值、恢复默认值；高级参数仅限现有 legacyLevelIndex 和种子。阈值编辑后点击“应用阈值”。
- 原共享引擎与协议未修改。达到动态阈值仅表示尝试激活；不虚构未来绑定关系。规则变化保留原 queueBasis，正确提示队列需要复查。正式导出沿用当前修订的求解门禁。

## 三个验收样例

用编辑器的导入功能选择 `examples/v0234-A/level.draft.json`、`v0234-B` 或 `v0234-C` 对应文件。三者均由第31关同一图案和容量分布构造，555像素、62球。共享引擎已完成默认五槽无道具求解及重放：A 62步（无绑定），B 60步（2对静态绑定），C 57步（2对静态绑定及3次动态激活）。样例通过脚本构造，不是实际浏览器编辑或通关记录；不加入正式30关目录。每个样例包含草稿、协议 JSON 和引擎证明。

## 验证状态

见 [本版验收记录](docs/v0234-preview/README.md)、[实际测试输出](docs/v0234-preview/test.txt)、[样例事件](docs/v0234-preview/samples.txt)、[基线文件逐字节核对](docs/v0234-preview/baseline-integrity.json)。

旧版报告及截图仅为历史资料。没有本版实际浏览器截图、完整浏览器试玩、生产构建或全量测试成功证据。需在依赖完备的环境完成24条验收后再生成 Final。没有进入 V0.23.5。
