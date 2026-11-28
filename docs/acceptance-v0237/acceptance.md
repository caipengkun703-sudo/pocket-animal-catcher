# V0.23.7 40项验收结果

2026-11-28 在Windows完成验收，**40/40通过**。结论综合自动化测试与真实浏览器操作；每项完整的测试源码与证据映射保存在[机器可读报告](acceptance.json)，本表记录实际结果及浏览器证据。

最终[npm test原始日志](final/17-test-release.log)：490/490通过，包含原386项和新增104项，失败、取消、跳过均为0。[生产构建日志](final/16-build-final.log)中Vue类型检查和Vite构建成功；[39个保护文件SHA-256](final/protected-sha256.json)一致，[原24个测试及辅助文件哈希](final/historical-tests-sha256.json)一致。[验证汇总](final/verification-summary.json)包含安装、历史求解、分析和旧浏览器记录复核。

[实际浏览器记录](browser-record.md)覆盖54组编号证据。浏览器为Windows的Codex内嵌Chromium，含390×844响应式操作；不是实体手机测试。前3个临时关卡由用户手动试玩，代理从第4关开始独立操作。七日签到循环、跨日/回拨、每日广告次数上限、重复回调及故障事务使用实际自动化测试验证，没有声称浏览器连续经过七天。

| 序号 | 要求 | 结果 | 实际结果与浏览器证据 |
| --- | --- | --- | --- |
| 1 | 新玩家初始体力正确 | 通过 | 新玩家页面为5/5；自动化检查初次初始化及重复读取。 [03-initial-energy.jpg](browser/03-initial-energy.jpg)、[06-protected-win.json](browser/06-protected-win.json) |
| 2 | 成功通关不扣除体力 | 通过 | 正式通关、使用道具通关和救援后通关均不扣体力。 [06-protected-win.json](browser/06-protected-win.json)、[09-tool-win.json](browser/09-tool-win.json)、[15-rescue-win.json](browser/15-rescue-win.json) |
| 3 | 最终失败只扣除一次体力 | 通过 | 待救援时体力1，放弃后0；再次失败和刷新保持一次结算。重复回调、并发连接用自动化验证。 [27-chargeable-pending.json](browser/27-chargeable-pending.json)、[28-chargeable-failure.json](browser/28-chargeable-failure.json)、[42-revived-final-failure.json](browser/42-revived-final-failure.json)、[43-final-failure-refreshed.jpg](browser/43-final-failure-refreshed.jpg) |
| 4 | 体力自然恢复正确 | 通过 | 默认20分钟规则由可控时钟测试；浏览器临时改为1分钟，真实经过周期后恢复，未改系统时间。 [22-test-config.jpg](browser/22-test-config.jpg)、[31-offline-before.jpg](browser/31-offline-before.jpg)、[32-offline-recovered.jpg](browser/32-offline-recovered.jpg) |
| 5 | 离线恢复正确 | 通过 | 关闭标签页超过配置的1分钟后重开，体力0→1；长时间离线及时间回拨边界另用自动化时钟验证。 [31-offline-before.jpg](browser/31-offline-before.jpg)、[32-offline-recovered.jpg](browser/32-offline-recovered.jpg) |
| 6 | 体力上限正确 | 通过 | 自然、广告、签到恢复均有上限测试；浏览器恢复至测试上限1，签到时5/5未溢出。 [05-sign-in.jpg](browser/05-sign-in.jpg)、[32-offline-recovered.jpg](browser/32-offline-recovered.jpg) |
| 7 | 零体力限制正确 | 通过 | 零体力受限制关卡显示补充弹窗，免费重玩仍可进入。 [28-zero-energy.jpg](browser/28-zero-energy.jpg)、[29-zero-energy-block.jpg](browser/29-zero-energy-block.jpg)、[30-zero-free-replay.json](browser/30-zero-free-replay.json) |
| 8 | 前5关新手保护正确 | 通过 | 自动化覆盖前5个启用关卡及第6关边界；代理浏览器独立操作第4、5关。前3关用户手动试玩不计作代理独立验收。 [06-protected-win.json](browser/06-protected-win.json)、[09-tool-win.json](browser/09-tool-win.json) |
| 9 | 已通关关卡免费重玩 | 通过 | 已通关关卡在零体力可进入，重玩失败不扣体力。 [26-free-replay-failed.json](browser/26-free-replay-failed.json)、[30-zero-free-replay.json](browser/30-zero-free-replay.json) |
| 10 | 体力系统可以关闭 | 通过 | 编辑器关闭开关后，零体力可新建挑战并通关；最终恢复默认开启。 [34-zero-disabled-entry.json](browser/34-zero-disabled-entry.json)、[35-disabled-energy-win.json](browser/35-disabled-energy-win.json)、[53-restored-default-config.json](browser/53-restored-default-config.json) |
| 11 | 道具初始赠送不重复 | 通过 | 首次四种道具各3；刷新不重发。迁移已有库存与配置页不提前初始化另有IndexedDB专项。 [04-initial-inventory.jpg](browser/04-initial-inventory.jpg)、[20-stock-refreshed.jpg](browser/20-stock-refreshed.jpg) |
| 12 | 道具使用成功后正确扣减 | 通过 | 四种道具成功使用，库存由各3降为各2，通关仍解锁动物。 [07-tool-undo.json](browser/07-tool-undo.json)、[08-tools-used.json](browser/08-tools-used.json)、[09-tool-win.json](browser/09-tool-win.json) |
| 13 | 无效道具操作不扣减 | 通过 | 浏览器随手拿预选后取消不扣库存；自动化验证无效操作及失败事务不扣库存。 [07-tool-undo.jpg](browser/07-tool-undo.jpg)、[08-tools-used.json](browser/08-tools-used.json) |
| 14 | 库存刷新后恢复 | 通过 | 奖励后刷新仍保留撤销库存4；IndexedDB关闭重开和并发领取测试通过。 [19-ad-completed.json](browser/19-ad-completed.json)、[20-stock-refreshed.jpg](browser/20-stock-refreshed.jpg) |
| 15 | 广告完整观看后正确发放奖励 | 通过 | 完整观看测试广告后撤销3→4、体力0→2，复活广告转移两球。 [12-revived-two-slots.json](browser/12-revived-two-slots.json)、[19-ad-completed.json](browser/19-ad-completed.json)、[36-energy-ad-plus-two.jpg](browser/36-energy-ad-plus-two.jpg) |
| 16 | 广告提前关闭不发放奖励 | 通过 | 提前关闭道具或复活广告不奖励；复活广告关闭仍保留待救援选择。 [16-ad-closed.json](browser/16-ad-closed.json)、[25-revive-ad-cancelled.json](browser/25-revive-ad-cancelled.json) |
| 17 | 广告失败不发放奖励 | 通过 | 加载失败、播放失败均未领取奖励，库存不增加。 [17-ad-load-failure.json](browser/17-ad-load-failure.json)、[18-ad-play-failure.json](browser/18-ad-play-failure.json) |
| 18 | 重复广告回调不重复发放 | 通过 | 重复playing/completed/领取回调和跨连接竞争由实际自动化测试验证；浏览器记录完整观看单次奖励及刷新保持。 [19-ad-completed.json](browser/19-ad-completed.json)、[20-stock-refreshed.jpg](browser/20-stock-refreshed.jpg) |
| 19 | 失败后正确展示救援界面 | 通过 | 共享运行状态失败后显示待救援界面，体力暂不扣除；移动尺寸也实际操作。 [11-rescue-pending.jpg](browser/11-rescue-pending.jpg)、[11-rescue-pending.json](browser/11-rescue-pending.json)、[24-mobile-rescue-offer.jpg](browser/24-mobile-rescue-offer.jpg) |
| 20 | 复活后正确释放两个普通槽位 | 通过 | 完整观看后普通槽5→3、救援槽0→2，刷新完整恢复。 [12-revived-two-slots.json](browser/12-revived-two-slots.json)、[13-rescue-refreshed.json](browser/13-rescue-refreshed.json) |
| 21 | 救援区精灵球可以继续吸附 | 通过 | 救援区球继续捕捉并完成；通关时两区均清空。 [14-mixed-rescue-progress.json](browser/14-mixed-rescue-progress.json)、[15-rescue-win.json](browser/15-rescue-win.json) |
| 22 | 救援区与普通捕捉区可以同时吸附 | 通过 | 实际通关动画审计包含normal/rescue事件，峰值同时6球和6粒子；移动绑定救援局再次通关。 [15-rescue-win.json](browser/15-rescue-win.json)、[40-bound-rescue-win.json](browser/40-bound-rescue-win.json)、[40-mobile-bound-win.jpg](browser/40-mobile-bound-win.jpg) |
| 23 | 同色球不得重复吸附同一像素 | 通过 | 实际动画审计重复像素为0；同色跨两区归属、像素唯一性和原到达顺序另有专项测试。 [15-rescue-win.json](browser/15-rescue-win.json)、[40-bound-rescue-win.json](browser/40-bound-rescue-win.json) |
| 24 | 复活后容量守恒 | 通过 | 转移、刷新、逐步消除至通关容量一致；再次失败夹具仍为16像素、普通5球及救援2球。 [12-revived-two-slots.json](browser/12-revived-two-slots.json)、[13-rescue-refreshed.json](browser/13-rescue-refreshed.json)、[15-rescue-win.json](browser/15-rescue-win.json)、[42-revived-final-failure.json](browser/42-revived-final-failure.json) |
| 25 | 绑定球救援符合规则 | 通过 | #1和#2整对转入救援区、双向bond保留，移动尺寸刷新后继续通关；非法引用及已完成伙伴边界由自动化验证。 [38-bound-pair-rescued.json](browser/38-bound-pair-rescued.json)、[39-mobile-bound-rescue.jpg](browser/39-mobile-bound-rescue.jpg)、[40-bound-rescue-win.json](browser/40-bound-rescue-win.json) |
| 26 | 每局复活次数限制正确 | 通过 | 复活次数为1，再次失败直接最终lost，不再次提供奖励；重复复活请求由自动化验证。 [41-repeat-rescue-before.json](browser/41-repeat-rescue-before.json)、[42-revived-final-failure.json](browser/42-revived-final-failure.json) |
| 27 | 放弃复活正确扣除体力 | 通过 | 第7关放弃救援体力1→0，重复结算不再扣；免费重玩放弃不收费。 [27-chargeable-pending.json](browser/27-chargeable-pending.json)、[28-chargeable-failure.json](browser/28-chargeable-failure.json)、[26-free-replay-failed.json](browser/26-free-replay-failed.json) |
| 28 | 复活后再次失败正确结算 | 通过 | 可解的专用4×4夹具通过实际UI第一次失败→复活→再次失败；revives=1、仅扣1次，刷新不重扣。 [41-repeat-rescue-before.json](browser/41-repeat-rescue-before.json)、[42-revived-final-failure.json](browser/42-revived-final-failure.json)、[43-final-failure-refreshed.jpg](browser/43-final-failure-refreshed.jpg) |
| 29 | 图鉴奖励领取条件正确 | 通过 | 家养5种唯一收藏后可领撤销1，未达成档位不可领；多分类和25档礼包条件由自动化验证。 [10-milestone-claimed.jpg](browser/10-milestone-claimed.jpg)、[11-rescue-pending.json](browser/11-rescue-pending.json) |
| 30 | 图鉴奖励不得重复领取 | 通过 | 领取后按钮为已领取且有唯一流水，重复领取和重复动物ID由自动化验证。 [10-milestone-claimed.jpg](browser/10-milestone-claimed.jpg)、[11-rescue-pending.json](browser/11-rescue-pending.json) |
| 31 | 每日签到正常领取 | 通过 | 浏览器领取第1日奖励并记录累计1；奖励按配置和体力上限发放。 [05-sign-in.jpg](browser/05-sign-in.jpg)、[06-protected-win.json](browser/06-protected-win.json) |
| 32 | 同日签到不得重复领取 | 通过 | 同日再次打开签到显示已领取；日期回拨和重复提交由自动化验证。 [21-signin-once.jpg](browser/21-signin-once.jpg) |
| 33 | 七日签到周期正确 | 通过 | 实际自动化使用可控本地日期验证七日循环、中断不重置及第8次新周期；未声称浏览器连续经过七天。  |
| 34 | 编辑器试玩不影响正式玩家数据 | 通过 | 编辑器试玩使用增加槽位并通关。前后正式player及库存、会话、奖励流水完全一致，只有读取引起clock/revision变化。 [46-official-before-preview.json](browser/46-official-before-preview.json)、[47-preview-win.json](browser/47-preview-win.json)、[48-official-after-preview.json](browser/48-official-after-preview.json) |
| 35 | 历史玩家收藏及通关数据不丢失 | 通过 | 版本1数据库迁移保留player、published和原始库存来源；浏览器试玩前后收藏/通关不变，归档后已有收藏保留。 [46-official-before-preview.json](browser/46-official-before-preview.json)、[48-official-after-preview.json](browser/48-official-after-preview.json)、[52-restored-empty-catalog.jpg](browser/52-restored-empty-catalog.jpg) |
| 36 | 运营参数配置生效 | 通过 | 恢复周期1分钟、上限1及体力关闭均通过页面生效；最终导出参数恢复默认。表单无效配置与并发保存由自动化验证。 [22-test-config.jpg](browser/22-test-config.jpg)、[32-offline-recovered.jpg](browser/32-offline-recovered.jpg)、[34-zero-disabled-entry.json](browser/34-zero-disabled-entry.json)、[53-restored-default-config.json](browser/53-restored-default-config.json) |
| 37 | 原有关卡求解及难度分析回归通过 | 通过 | 原30关、原31关和A/B/C求解重放通过；34份分析的1652帧、3619可解分支和1500模拟路径复核通过。新增浏览器绑定夹具8步证明及分析回放win。 [37-base-five-slot-win.json](browser/37-base-five-slot-win.json)、[44-browser-analysis-report.json](browser/44-browser-analysis-report.json)、[44-analysis-regression.jpg](browser/44-analysis-regression.jpg)、[45-analysis-replay-win.jpg](browser/45-analysis-replay-win.jpg) |
| 38 | 原有自动化测试保留并通过 | 通过 | 最终490/490，失败/取消/跳过均0；原386项保留，24个原测试及辅助文件SHA-256未变。  |
| 39 | 新增运营系统专项自动化测试 | 通过 | 新增104项，覆盖运营规则、IndexedDB、广告幂等、救援边界、异步会话、预览初始化及Worker诊断。  |
| 40 | 生产构建及实际浏览器验收通过 | 通过 | Windows完整依赖安装及vue-tsc/Vite生产构建成功；本版实际浏览器54组编号证据，含390×844响应式操作、通关、跨页冲突恢复、默认空目录及默认参数恢复。 [23-mobile-inventory.jpg](browser/23-mobile-inventory.jpg)、[40-mobile-bound-win.jpg](browser/40-mobile-bound-win.jpg)、[49-cross-tab-rejected.json](browser/49-cross-tab-rejected.json)、[50-cross-tab-restored.json](browser/50-cross-tab-restored.json)、[51-cross-tab-win.json](browser/51-cross-tab-win.json)、[52-archived-test-release.json](browser/52-archived-test-release.json)、[53-restored-default-config.json](browser/53-restored-default-config.json) |

[最终移动布局复核](browser/54-mobile-layout.json)：390×844视口含15px滚动条，内容宽375与scrollWidth375相等，没有横向溢出。[证据交叉复核](browser-verification.json)12/12组通过，原始执行日志见[最终复核](final/18-browser-evidence.log)。

## 回归与交付边界

原30关、原第31关、A/B/C绑定样例、基础五槽无道具求解和难度分析均保持回归通过。原V0.23.6的35项主任务及14项并行动画验收资产完整保留，没有覆盖历史报告；[开发前复测](preflight.md)与本版最终日志分别归档。

救援属于用户批准的新增共享运行扩展，原39个受保护文件不改。正式发布门禁和难度评分不计入复活能力。普通区与救援区真实通关审计的并行动画峰值6球，重复像素0。

收尾通过编辑器归档或停用全部10条临时测试条目并重新发布；当前启用关卡0，100种动物和4分类完整，已有6只收藏保留。工程默认运营目录仍为空，临时包仅保存在验收目录。[已知限制](known-issues.md)涵盖本地时间、同源存储、模拟广告及平台范围；最终Git提交由交付记录另行补齐。
