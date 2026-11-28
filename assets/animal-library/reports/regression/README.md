# V0.23.7.1 原工程回归实测

在V0.23.7原Git基线 `f9a337b21d97e3103abb72189e6765096fc5a71c` 派生的素材工作树中运行。执行日期为2026-11-28。所有命令均实际执行，未修改测试、断言、共享引擎或游戏源码。

| 命令 | 实际结果 | 退出码 |
| --- | --- | ---: |
| `npm test` | 490/490通过；失败、取消、跳过、待办均为0 | 0 |
| `npm run build` | vue-tsc检查及Vite生产构建成功 | 0 |
| `npm run verify:protected` | 原39个受保护文件全部与V0.23.1基线SHA-256一致 | 0 |
| `npm run verify:levels` | 原30关全部求解通过 | 0 |
| `npm run verify:manual` | 555像素、62球、59步手动31关历史证明重放通关，五槽无道具，往返一致 | 0 |
| `npm run verify:bonds` | A/B/C均求解及共享引擎重放成功，通关步数62/60/57 | 0 |
| `npm run verify:analysis` | 34份分析报告通过，1652个状态帧、3619个已证可解分支、1500条模拟路径验证通过 | 0 |

部分历史关卡分析覆盖率不足，脚本仍保留 `unrated`，没有改成已评级，也没有将未知分支标成无解。

每个命令保存原始 `*.stdout.txt`、`*.stderr.txt` 和 `*.result.json`，后者包含实际启动/完成时间、耗时、退出码和输出文件SHA-256。机器汇总见 `summary.json`。空stderr文件意味着该次命令没有写入stderr，不代表占位报告。

`protected-sha256.json`列出39个文件的基线及实际散列；`git-protection.json`保存Git基线、分支、工作树状态、原测试文件列表及 `git diff --exit-code HEAD` 的实际结果。复核时已跟踪工程文件差异为空，仅新增独立素材与工具目录。

初次报告包装器在Windows终端回显Unicode勾号时遇到GBK编码异常，项目test/build本身已退出0且原文保存成功。已修复**新增包装器**的UTF-8回显，并重新执行test/build，最终完整命令退出0。没有为解决该问题修改任何原工程文件或测试断言。

本次按任务范围没有重新执行旧游戏浏览器验收。manual/bonds脚本验证的是历史验收路径和真实引擎状态，不能称为本轮重新进行浏览器操作；绑定报告中 `verifiedBrowser:false` 原样保留。图片导入及静态预览浏览器记录应查看本阶段对应独立报告。

重新运行相同项目回归：

```powershell
python art-tools/run_project_regression.py test build verify:protected verify:levels verify:manual verify:bonds verify:analysis
```

该命令需要完整原工程与已安装的项目依赖；仅含美术资产的独立压缩包不包含游戏工程，不能仅凭素材包重跑游戏回归。独立素材质量测试可以使用包内的Python工具和动物资料快照运行。
