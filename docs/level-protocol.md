# JSON 关卡协议 1.0.0

协议版本与产品版本独立；本次产品为 V0.23.0。结构定义在 `levels/level.schema.json`；游戏、编辑器共用 `packages/level-format/index.js` 做跨字段检查。全部 30 关都是完整示例。

| 字段 | 含义 |
| --- | --- |
| schemaVersion | 固定 `1.0.0`；不支持的版本拒绝加载 |
| id / order | 稳定关卡 ID / 从 1 开始的顺序；原 30 关禁止重排，以保持零起始存档索引 |
| name / emoji | 展示名称 / 图鉴符号；客户端输出时转义，不执行 HTML |
| board.width / height | 正方形边长；原 1–9 关 22，10–14 关 26，15–30 关 28；协议支持 1–64 |
| board.cells | 行优先数组，左上原点，`index = y * width + x`；-1 空格，0–5 调色板索引 |
| palette | 六个 `#RRGGBB` 颜色，顺序具有语义 |
| queue | 四个数组，每列顶部在索引 0，后续按索引补位；前三项可见 |
| queue[c][r].id | 全关唯一正整数，用于绑定与搜索状态 |
| queue[c][r].c / n | 颜色索引 / 球容量；首关规则最大 8，其他最大 12 |
| queue[c][r].bond | 可选，指向另一列球的 ID；两球必须互指 |
| rules.ruleset | 固定 `animal-catcher-v0229` |
| rules.slotCapacity / queueColumns / visibleRows | 固定 5 / 4 / 3；道具的临时第六槽由运行时维护 |
| rules.legacyLevelIndex | 原零起始等级参数，控制旧生成器和绑定行为；自定义关卡需显式选择 |
| rules.bondMilestones | 消除比例阈值；原 1–3 关空，4 关 `[0.25,0.5]`，5–30 关 `[0.25,0.5,0.7]` |
| generation | `algorithm: legacy-v0229`、基础 `seed: 20261124`、`difficulty: 2`；用于保留“换一局”的原生成行为 |
| referenceSolution | 可选原生成器路径，列号 0–3，`scope: initial-queue-only`；不是动态绑定通关证书 |

同色球容量合计必须等于同色像素数。绑定 ID 必须存在、互指且位于不同列。尺寸、数组长度、容量、阈值和索引异常均阻止应用/导出/试玩。结构正确仍可能无解；编辑器另用共享核心验证。

`levels/index.json` 保存按顺序排列的 `{id,order,name,emoji,file}`；客户端并行加载独立文件，校验 ID/顺序，任意文件失败时显示具体错误，不静默回退旧内嵌关卡。目前目录文件名采用 `level-XX.json`。新增正式关卡目录和超过 30 关的存档扩展不属于本阶段；自定义关卡可从编辑器临时试玩。

默认开局和“重开”直接深复制 JSON 的 queue，不再重新生成关卡；“换一局”继续调用原生成器，seed 增量、容量上限、候选迭代数与旧版一致。修改 JSON 的 cells、palette、queue 后刷新即可加载对应关卡；编辑器也可导入并临时试玩，不必修改项目原始文件。

本次保留的运行规则：从底部暴露像素中选择最低的同色格，同高度从左到右；选定列后沿该列向上，直至阻挡或容量用尽，再选择其他列。捕捉球按选择 serial 排队，每颗处理后重新扫描最早球；绑定仅在稳定状态按阈值尝试，沿相邻列前两排斜向配对，两球均到队首且有两空槽才能选取。

共享模块没有 DOM 或 Vue 依赖。`createRules` 的 size/levelIndex/seed/milestones 来自 JSON。`nextCaptureSlot`、`selection`、`nextColumnCapture`、`outcome`、`activateBonds` 同时服务客户端和验证器。历史 `advance/solve/generate` 保留用于复现旧球序、绑定候选安全筛选及网方案策略；编辑器只调用 `solveLevel` 并通过 `validateSolution` 重放成功路径。

`solveLevel` 返回 solved / unsolved / budget，并提供 verified、path、visits、probeVisits。验证范围为默认五槽、无道具、每步等动画稳定。budget 是主搜索节点上限；为保持旧绑定规则，每个候选绑定的安全筛选仍有独立 20000 节点上限。Worker 可取消，超时/预算耗尽不代表无解。
