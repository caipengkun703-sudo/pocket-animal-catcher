# 精灵球绑定规则

当前正式关卡使用 `rules.bondPolicy = "visible-diagonal-v1"`。静态预设在两端分别保存对方 ID，来自相邻列且相差一排。可以在队列深处预设。只有两颗球同时到达第一、二排的相邻列斜对角时才激活。动态绑定同样只从这十二种有向位置中选择两颗可用球，沿用关卡的触发阈值与种子。

关卡文件的 `bond` 表示预设对象。游戏及分析工具通过 `initialQueue(level)` 建立运行队列，用 `pendingBond` 保存待激活预设。待激活的球可以单独取走，另一端会取消预设。已激活的球使用双向 `bond`，补位后可以在首排水平相邻。普通选取需要两球同时位于列首，且有两个空闲槽位；随手拿和捕捉网沿用各自的准入和结算规则。

编辑器、服务器和本地发布复用同一项几何校验。新发布的关卡只要含有静态预设或动态触发，就必须采用当前标记，并针对当前指纹重放通关证明。导入已有存档时，先验证队列来源和快照合法性，再恢复运行状态。旧关卡未声明标记时沿用即时静态绑定；`visible-distance-3-v1` 沿用前三排三格规则。研发工具可用 `readArchivedPackage` 校验及重放已有归档，普通正式目录导入使用 `importPackage`。

运行 `node --test tests/diagonal-bond-policy.test.mjs tests/visible-bond-policy.test.mjs` 可同时复验现行规则与历史规则。运行 `node scripts/diagonal-bonds/editor-browser.mjs` 可从编辑器导入第 5 关，验证配对、撤销、求解、导出和分析回放。
