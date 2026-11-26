# V0.23.4 浏览器实际操作记录

本报告对应真实 Windows 浏览器操作，不是纯引擎重放。输入通过按钮、表单、文件选择器及鼠标完成；页面数据仅从可见 DOM/JSON 编辑框读取，没有注入游戏内部状态。引擎仅作独立比较基准。

开发地址 http://127.0.0.1:5194/editor/ ，生产预览地址 http://127.0.0.1:4194/editor/ 。测试服务和此次创建的标签页已关闭；用户原有 5173 页面未动。

## 编辑器

browser-operations.json 保存44条带时间的操作观察。涵盖第31关导入、绑定开关、ID5/6双向绑定、伙伴定位、解除、同列/自身/重复拦截、删除/拆分/合并保护、移动、底部ID60/61绑定、批量清除取消/确认、撤销重做和刷新恢复。

line-geometry.json 保存6组窗口与滚动位置检查。连线两端与对应球中心一致，裁剪范围匹配滚动容器。截图04、05显示长队列与窗口调整结果。

动态规则实际检查了关闭/开启、2次/3次预设、阈值增删改、非法值提交回退、默认恢复、索引31/种子42、前三关禁用、首关现有容量超8时索引修改拒绝。首关正式数据上新增容量9被拦截。修改规则不改变手动队列。对应 JSON 深比较见 rule-json-consistency.json。

样例C求解后分别解除绑定、修改种子：已验证结果失效，正式导出禁用；撤销恢复规则仍需重新求解。悬空引用夹具是明确标注的独立非法测试草稿，仅用于拦截验收，未改正式关卡。

## 样例C真实通关

源：examples/v0234-C/level.draft.json，555像素，62球，两对静态绑定，阈值25/50/70%。导入后界面求解得到57步路径，使用“已验证试玩”打开独立游戏。

- 实际通过游戏按钮逐次选择57步，默认5槽，未点击道具。
- 第4步后占用4/5槽：实际鼠标点击第一列绑定球，前后棋盘、队列、槽位及状态完全相同。
- 第7步选中ID12/6、第10步选中ID2/14，两次操作均同时移走两颗静态绑定球。
- 第13、26、37步出现动态绑定视觉标记，对应ID23/15、40/34、35/56。原引擎事件索引从0起算，分别为12、25、36。
- 每一步比较完整784格棋盘、槽内颜色/剩余容量多重集、12个可见队列位置的颜色/容量/绑定，以及首排可选状态。游戏界面不暴露ID，事件ID通过已知队列位置与原引擎映射核对；未声称直接读取隐藏ID。
- 最终555/555、队列0、槽位0/5，显示“救援成功”。撤回库存从0到0，其余三个道具从1到1。

原始数据：../../examples/v0234-C/browser/playthrough.json。独立复核命令：`node scripts/verify-browser-bonds.mjs`，输出 verify-browser-bonds.log。该命令验证已经记录的真实操作，**不会启动浏览器**，不能代替将来版本的浏览器回归。

## 导出与恢复

通过编辑器下载 exported.level.json、exported.draft.json；刷新后整个草稿关卡字段不变。将正式文件重新导入后，创建新UUID并推荐空闲编号，除这两个身份字段外所有内容深比较一致。见 C/browser/refresh.json、roundtrip.json。

## 生产构建

production-original30.json：30个正式关卡逐个点击、读取JSON编辑框，与源文件全部字段比较通过。
production-smoke.json：正式dist导入C、62球显示、非法重复阈值恢复25/50/70、Worker求解57步、正式导出可用。开发与生产控制台记录未发现error/warn。

## 截图索引

| 文件 | 内容 |
|---|---|
|01-initial-binding.jpg|第31关初始绑定|
|02-invalid-threshold-before-fix.jpg|修复前错误输入滞留|
|03-invalid-threshold-restored.jpg|修复后回退并显示原因|
|04-long-queue-bottom.jpg|长队列底部绑定|
|05-resized-binding-lines.jpg|窗口改变后的连线|
|06-clear-confirm.jpg|批量清除二次确认|
|07-threshold-validation.jpg|阈值与规则验证|
|08-first-level-capacity.jpg|首关容量保护|
|09-dangling-protection.jpg|悬空绑定高亮及导出拦截|
|10-mixed-editor-solved.jpg|C在编辑器求解通过|
|11-mixed-game-start.jpg|C独立试玩开始|
|12-one-free-slot.jpg|仅一个空槽时禁用绑定球|
|game-step-7.jpg、game-step-10.jpg|两次静态绑定同时选取后的状态|
|game-step-13.jpg、game-step-26.jpg、game-step-37.jpg|三次动态绑定实际出现|
|13-mixed-game-win.jpg|57步实际救援成功|
|14-reimported-C.jpg|正式关卡重新导入|
|15-production-editor.jpg|生产版非法输入回退与求解|
|16-production-editor-final.jpg|生产版最终绑定工作区|
