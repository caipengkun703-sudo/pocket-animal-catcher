# 共享引擎接口审查

现有公开接口足以完成运行中状态分析，无需修改39个受保护文件。

`createRules` 构建与当前关卡一致的规则；`cloneState` 克隆数组、队列、槽位及动态绑定状态；`topPairColumns` 返回固定五槽下合法联合选取；`outcome` 判定进行/胜/负。

每次转换调用 `validateSolution(克隆状态, [发起列], {total:开局有效像素, capacity:5})`。它内部执行原有 `advanceRuntime` 与动态绑定激活，保留 `bondsActivated`、`bondTrySignature`。所有步都传开局总像素，而不是当前剩余像素。回放先验证整条证明，再逐步执行，并核对最终状态。

后续求解调用原 `solveLevel(操作后克隆状态, {total,capacity:5,budget})`，直接映射 solved / unsolved / budget；没有另写求解器。分析器只负责枚举、预算、记录、聚合和评分，不自行删除像素或安排补位。

分析 Worker 独立于现有求解 Worker。流式任务使用递增令牌、修订号、规则指纹与完整数据身份校验；旧进度、成功结果、错误事件均不能覆盖当前草稿。取消终止 Worker。回放组件只消费快照，不触发任何草稿写操作，也不访问玩家 localStorage/sessionStorage。

已知接口限制：没有动画帧瞬时占用接口；单次动态绑定探测不可切片。采用明确标注的稳定状态与槽位需求上界，以及任务取消/调用间预算截断，未擅自改受保护实现。
