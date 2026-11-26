# V0.23.1 草稿协议与数据状态

## 协议分层

正式关卡继续使用 `schemaVersion: 1.0.0`、`levels/level.schema.json` 和 `packages/level-format` 原校验器，均未修改。草稿是独立编辑器封装；其结构校验位于 `packages/editor-model`，不能用草稿校验结果替代正式校验。

```json
{
  "format": "animal-catcher-editor-draft",
  "draftVersion": 1,
  "id": "draft-<UUID>",
  "createdAt": "2026-11-25T02:30:15.000Z",
  "updatedAt": "2026-11-25T02:35:56.000Z",
  "revision": 42,
  "source": null,
  "targetPixels": {"min": 500, "max": 600},
  "queueBasis": null,
  "pendingJson": null,
  "level": "此处为完整关卡对象；实际样例见 examples/mint-cat.draft.json"
}
```

上面只展示封装字段；可导入的完整样例见 [mint-cat.draft.json](../examples/mint-cat.draft.json)。

| 字段 | 含义 / 约束 |
| --- | --- |
| format / draftVersion | 固定 `animal-catcher-editor-draft` / 整数 1 |
| id | `draft-` 前缀唯一 ID；新建/复制/导入使用 `crypto.randomUUID()`；必须等于 `level.id` |
| createdAt / updatedAt | ISO 时间字符串；修改时间不早于创建时间。克隆/导入产生新文档时间 |
| revision | 文档修改序号，每次提交加一；画布一笔可包含多个提交，但撤销记为一笔 |
| source | null，或 `{kind: official|draft|import, id, name, order}`；记录复制/导入来源 |
| targetPixels | 0–4096 的整数范围，min ≤ max；只是绘制目标，不是运行协议约束 |
| queueBasis | 生成/引入队列时 board、rules、generation 的精确 JSON 指纹；null 表示未建立基准 |
| pendingJson | null 或尚未应用的文本，最多 2,000,000 字符；可不是合法 JSON，仍可保存 |
| level | 正式结构的可编辑内容；草稿允许所有 cells 为 -1、四列为空、各色球容量不匹配 |

草稿仍要求固定六色 `#RRGGBB`、1–64 正方形、行优先 `cells[y*width+x]`、颜色 -1..5、四列队列、球容量 1..12、五槽/三排及原规则集。不得通过草稿设置任意颜色数量、非法数组长度或新玩法常量。正式协议中容量守恒、球 ID/绑定等更严格约束在正式操作入口再次检查。

导入时无论同名、同编号或相同 UUID，都生成新文档。编号与现有工作区冲突时，选择从 31 开始首个未占用编号。用户不能通过导入覆盖原 30 关或已有草稿。旧源 JSON 文本中的源 ID/源编号在应用时映射为新草稿身份；其它显式冲突编号会报错。

## IndexedDB 存储

数据库 `animal-catcher-editor-drafts`，版本 1，仅含 `drafts` object store（keyPath: `id`）。物理记录为：

```text
{id: draft.id, version: 数据库提交版本, draft: 完整草稿封装}
```

`version` 与用户可导出的 `revision` 不同：前者用于并发比较，后者跟踪文档修改。一次读写事务中先读版本、检查期望版本、再写入。事务 `oncomplete` 才视为已保存；单个请求成功不能替代事务提交完成。删除也检查版本。多窗口冲突或已被删除时保留当前内存内容并报告失败，建议导出备份、刷新处理，不自动覆盖。

450 ms 防抖合并修改，同一草稿写入串行执行。保存途中有新修改时，旧写完成不会将新修订错误显示为已保存；协调器继续提交最新快照。手动保存加入现有写入，不创建重复事务。页面隐藏时尝试提交；离开且仍有未提交修改时请求浏览器离开提示。已保存内容可刷新/关闭再恢复，不能保证断电或浏览器强制终止前尚未提交的修改。

状态为 `unsaved`（未保存）、`saving`（保存中）、`saved`（已保存）、`error`（保存失败）。无 IndexedDB、禁止访问、超时、事务失败、存储配额及版本冲突会产生明确错误。可以重试和导出草稿文件。数据库是浏览器按 origin 隔离的本地数据，与正式游戏 localStorage 键完全独立。

## 统一编辑状态与运行准入

`App.vue` 只有一个选中关卡视图：正式关卡只读数据或 `draft.level`。绘图、属性、调色板、应用 JSON 都通过 `changeDraft` 提交不可变快照。属性输入组件保留正在输入的缓冲，避免保存状态重绘覆盖文字；失焦/Enter 校验，Ctrl+S 先提交该输入。

JSON 输入先进入 `pendingJson`，应用前不能绘图、切换关卡或执行正式操作。无效文本不会替换 `draft.level`，仍可以保存/导出恢复。应用后画布、统计、队列预览读取同一 `level`。

`playableLevel` 先拒绝待应用文本，再调用未修改的 `assertLevel`。UI 按钮也根据原 `validateLevel` 禁用。Worker 和独立游戏入口仍各自按原正式协议验证，不能仅依赖按钮是否可点。

任何已提交草稿变化都会清除当前求解结果并取消 Worker；回包还需符合文档 ID + revision，避免旧结果覆盖新状态。board/rules/generation 改动使 `queueBasis` 不匹配，提示重新生成捕捉球；队列/规则/像素变化会删除嵌入的旧 `referenceSolution`。名称、编号、HEX 不改变颜色索引规则。

队列生成 Worker 直接调用已有 `createRules().generate`。求解仍调用原 `solver.worker.ts`，生成结果不被当作正式通关证明。

## 画布与历史

Canvas 2D 继续绘制固定六色及透明棋盘格。Pointer Capture 让释放鼠标于画布外也能正常结束一笔；Bresenham 插值补齐快速拖动经过的格子，填充是四连通迭代遍历。镜像映射为 `x → width - 1 - x`。坐标根据当前 CSS 尺寸换算，缩放不改变行优先索引。

每个草稿独立保存最多 100 条内存撤销记录，连续拖动合并为一笔；撤销后新操作清空重做。历史快照含 level、targetPixels、queueBasis，不回退创建时间、UUID 或修订序号。刷新后历史清空，当前完整草稿保留。

事务完成与指针捕获实现参考：[MDN IDBTransaction](https://developer.mozilla.org/en-US/docs/Web/API/IDBTransaction)、[MDN Pointer events](https://developer.mozilla.org/en-US/docs/Web/API/Pointer_events)、[MDN setPointerCapture](https://developer.mozilla.org/en-US/docs/Web/API/Element/setPointerCapture)。
