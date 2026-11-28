# V0.23.7 开发前置检查

日期：2026-11-28。状态：**基线通过；救援规则扩展方案待用户确认，尚未实现 V0.23.7 功能，也未生成正式交付包。**

## 工程来源

- 从本机 V0.23.6 正式工程克隆至独立 `animal-catcher-v0237/`，未重新初始化 Git。
- 基线：`cffc42df3d9311a97743352205c5ebbc805d4c42`，保留此前五个提交。
- 原 V0.23.6 工程、ZIP、历史关卡、测试和验收资产不覆盖。
- 当前 package 版本仍为 0.23.6，避免将准备阶段标记为已完成的新版本。

## 本次实际执行

完整时间、耗时、退出码见 `baseline/commands.json`，11 条命令全部退出 0：

| 命令 | 结果 |
| --- | --- |
| npm ci | 安装成功 |
| npm test | 386 通过；0 失败、跳过、取消 |
| npm run build | Vue 类型检查及 Vite 生产构建成功 |
| npm run verify:protected | 39 个文件与历史基线 SHA-256 一致 |
| npm run verify:levels | 原 30 关通过 |
| npm run verify:manual | 第31关手动样例通过 |
| npm run verify:bonds | A/B/C 绑定样例通过 |
| node scripts/verify-browser-bonds.mjs | 已归档浏览器证据复核通过 |
| npm run verify:analysis | 历史分析资产回归通过 |
| npm run verify:browser-analysis | 已归档分析操作记录复核通过 |
| npm run verify:browser-operations | 已归档运营和多球并行操作记录复核通过 |

上述 browser 脚本复核已有真实浏览器记录，**本次准备阶段没有重新操作浏览器，不能作为 V0.23.7 新功能验收。** 最后一个脚本更新的 V0.23.6 记录已另存到本版本 baseline，原历史文件恢复为提交中的原始字节。

## 前置功能结论

现有运营专项测试和浏览器记录覆盖正式关卡管理、空运营目录、100 种动物/四分类、通关收藏幂等、道具通关、试玩隔离、2/3/5 球并行、同色像素归属及动画清理。此次重新运行均通过。原30关作为历史数据保留，未重新发布为正式运营关卡。

没有发现阻止开发的基线缺陷。发现的是新增救援需求的接口缺口：原引擎只有一类捕捉槽位，不能表达“可继续吸附、但不能接纳新球”的独立救援槽位。接口探针结果见 `baseline/rescue-interface-probe.json`。

下一步需确认 `rescue-proposal.md` 的扩展方案，尤其是绑定处理及动态绑定延后策略。依据任务第5节要求，在确认前不实施救援核心扩展，不生成 `animal-catcher-v0237-final.zip`。
