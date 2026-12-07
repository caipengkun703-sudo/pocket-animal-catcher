# V1.0.0 正式版关卡、图鉴与旧存档复验

2026 年 12 月 7 日在 Windows 本地使用 Node.js v24.22.0 重跑原有校验。运行源码为已验收的提交 `a89b886080a9f3e094cc308163641cbc567a1431`，图鉴像素对比读取本轮新生成的微信正式生产目录。开发工具、自动化终端与手机的结果分别记录。本文覆盖本地校验。

| 检查 | 实际结果 | 原始证据 |
|---|---|---|
| 125 关协议、唯一球 ID、绑定、六色容量、五槽无道具证明 | 全部通过。125 个唯一关卡 ID 和 125 个唯一动物 ID。每关依原路径达成胜利，均使用 5 槽、0 道具、0 救援。各关指纹、操作步数、证明 SHA-256 与验收版逐项相同 | [逐关明细](levels/final-levels.json) · [运行日志](levels.log) |
| 绑定激活与矩形画布动画坐标 | 重放中观测到 143 次静态绑定和 25 次动态绑定激活，遵守相邻列第一、二行首次激活条件。动物园 25 关逐一验证 11,507 个飞行像素起点，重放校验覆盖颜色与实际球 ID | [汇总](summary.json) · [逐关检查](levels/final-levels.json) |
| 图鉴资源及关联 | 五个分类各 25 种。正式包内每个动物均有立绘和剪影，各 512 × 512。与验收美术解码后逐像素比对，250 张、65,536,000 个 RGBA 像素全部相同。包内游戏脚本 SHA-256 为 `e5685755ab9e16f536fef40349f62819e970bfe4694c412f01f58dcad8b77108` | [逐图路径及像素摘要](gallery-pixels.json) · [校验命令输出](gallery-pixels.log) |
| 小鸡试玩 | 原证明按五槽、零道具和零救援求解回放并与 RC 证明一致。全分支 92,400 条胜利路径，0 条失败路径。随机与优先释放槽位两种策略 × 两组种子 × 每组 1,000 局，4,000 局全部通关 | [通关证明](practice/practice-proof.json) · [全分支与模拟](practice/practice-analysis.json) |
| 已有 100 关进度 | 分别从第 100 关进行中的存档和已通关存档加载，沿正式选关与结算路径继续至第 125 关。起始体力 4 点，结束仍为 4 点，道具库存、音乐、音效和试玩完成标记保持。重玩最终关未重复解锁，重启后重复领取图鉴奖励被拦截 | [旧存档与解锁结果](campaign-save/final-save.json) · [运行日志](campaign-save.log) |
| 已有动物园进度 | 从 V0.30.1 回归样本恢复 120 个通关记录与收藏及第 121 关中途状态，补完该关后重开，121 个通关及收藏仍在，体力、道具和此前已领取的图鉴奖励一致 | [升级结果](levels/upgrade-save.json) · [输入样本摘要](levels/baseline-save.json) |
| 图鉴、试玩专项测试 | 7/7 通过，跳过 0 项。全量套件另行统计，专项数量不另加 | [TAP 原始记录](gallery-practice.log) |

存档数据是用正式运营接口和固定测试时钟生成的本地验收样本。手机微信强制退出、广告播放或真机存储异常的表现需以单独的设备记录为准。

## 重跑命令

在上述提交的工程根目录运行。环境变量 `AC_QA_OUTPUT` 和 `ZOO_AUDIT_OUT` 指定各项独立的结果目录。关卡任务使用提交内的 V0.30.1 输入样本和校验基准 `3c647e9a483120a1ccead21cc253faeec64bd706`，存档任务使用随附的第 100 关测试样本。

| 工作 | 实际执行命令 |
|---|---|
| 全关重放、121 关存档 | `node scripts/v0301/qa-regression.mjs final .` |
| 第 100 关中断、101–125 解锁、终局与重启 | `node scripts/v0300/stage2-audit-save.mjs final` |
| 试玩求解与模拟 | `node scripts/v0281/verify-practice.mjs` |
| 图鉴与试玩专项 | `node --test --test-reporter=tap tests/zoo-formal-release.test.mjs tests/wechat-capture-practice.test.mjs` |
| 正式包逐像素比对 | `python gallery-audit.py <验收源码目录> <本轮正式构建目录> gallery-pixels.json` |
