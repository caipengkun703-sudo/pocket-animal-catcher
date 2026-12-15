# 口袋动物捕捉 V1.2.0 Stage3.1

本包专供策划复核。原版 175 关独立冻结。七关各提供一份未生效的对照方案，三关仅观察。未覆盖候选、未接入正式工程、未上传或发布。

## 开始试玩

1. 完整解压，用浏览器直接打开 [web/index.html](web/index.html)。点关卡后可切换原版或建议版，按 1—4 或点选列首。试玩记录和评价按版本分开，可导出。页面按关号区分 7 个对照关和 3 个观察关。
2. 微信开发者工具选择小游戏，导入 [wx/dist](wx/dist/)，可直接识别 project.config.json。另有 [微信独立工程压缩包](wechat-stage3.1-compare.zip)。[微信使用说明](wx/README.md) 含备注和异常处理。试玩用现有项目标识，勿作为生产构建上传。
3. 建议先用原版与建议版各试一次再看路径。第 163 关可额外测试连续两次点击第 4 列。第 144→145 及 163→164 请按顺序连玩，第 159 关重点记下后半程卡点。第 132、135 关供对照。第 155、156、174 关仅有原版。
4. 先填写 [人工验收单](reports/review-10.csv) 或保存试玩备注。请逐关决定保留原版、采用建议或继续复核。不会自动合入。

## 结果与证据

| 内容 | 入口 |
|---|---|
| 七关专项复核，含可见颜色、槽位释放、开局、双选、风险及建议 | [阅读报告](reports/review.html) · [Markdown](reports/review.md) · [对照表](reports/compare-7.csv) |
| 全部 175 关曲线，建议以单独的点显示 | [离线交互曲线](curve/index.html) · [高清图](curve/curve-175.png) · [逐关表](curve/curve-175.csv) |
| 原候选独立冻结、协议、证明与美术 | [候选说明](candidate-175/README.md) · [175 关索引](candidate-175/reports/candidate-175.csv) · [逐关摘要](candidate-175/reports/freeze.json) |
| 七关未合并的对照配置及五槽证明 | [原版](original/data/) · [建议版](proposal/data/) · [同列交换表](planning/choices.json) |
| 本轮对照与路径证据 | [112,000 局复测](validation/README.md) · [逐步观察](paths/signals.csv) · [自动化与设备范围](reports/tests.md) |
| 文件保护与变更 | [原包核对](baseline/README.md) · [Git 记录](reports/GIT.txt) · [文件摘要](SHA256SUMS.txt) |

冻结快照中的历史统计仅用于校对和整条曲线。原版、建议版的独立新模拟日志分别在 original/analysis/new 和 proposal/analysis/new。planning 中为筛选过程，validation/screened 为未选用的首轮蚂蚁方案。最终七份数据以 proposal/data 和 validation/comparison.json 为准。未执行官方编译、iOS 或安卓真机验收。
