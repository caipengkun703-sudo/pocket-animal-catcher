# 复算与内容制作

交付环境为 Windows、Node.js 24.22.0、npm 11.19.1、Chrome 158。发布包已经包含两版内容。复核可以直接读取已交付文件。

```sh
npm ci
npm test
npm run build
npm run verify:protected
npm run verify:levels
npm run verify:manual
npm run verify:bonds
npm run verify:analysis
npm run difficulty:verify
```

`difficulty:verify` 对比原版 1,619 个文件的 SHA-256，重新读入新版发布包，逐关使用共享引擎求解与重放，对照并行捕捉事件，重新执行通关路径分支分析、四种策略各 1,000 局并复算 V1 与 V2。001 的特殊证书可用下列独立命令再生成。也可用 `node scripts/difficulty-v2/verify.mjs 4,5,11,12,13,14,100` 指定编号。

## 独立重复实验

```sh
npm run difficulty:calibrate
node scripts/difficulty-v2/coverage-witness.mjs
npm run difficulty:holdout
```

第一条运行 9 个独立样本并重写校准报告。第二条从旧版 001 关求证 11 个原先未判定的动作，其中正例给出完整续走路径，负例再交原求解器穷尽验证。第三条在预留的种子 20270317 下运行四策略各 1,000 局、共 100 关，并校验内容指纹。三个命令都应在可写的解压副本中执行。三步前瞻主实验的种子为 20261130，原三策略沿用每关历史种子。不同种子的算法策略胜率均保留在逐关报告中。

## 重排工具

有意重新生产内容时，使用独立工作副本。以下命令会重建派生数据与新版目录。原始输入位于 `campaign/expert100/`，工作检查点位于 `.difficulty-v2-work/`，独立 Git 归档不包含临时检查点。交付的完整关卡、证明、最终报告可脱离这些检查点使用。

```sh
python scripts/difficulty-v2/baseline.py <原始百关ZIP的实际路径>
node scripts/difficulty-v2/coverage-witness.mjs
node scripts/difficulty-v2/jobs.mjs review
node scripts/difficulty-v2/jobs.mjs baseline-v2
node scripts/difficulty-v2/tune-all.mjs
node scripts/difficulty-v2/retry.mjs
node scripts/difficulty-v2/finale-search.mjs --jobs=5 --count=320 --waves=8
node scripts/difficulty-v2/release.mjs
npm run difficulty:holdout
npm run difficulty:verify
```

重点核对 [重排筛选条件](../../campaign/expert100-v2/selection-policy.json)、[终关定向搜索的逐轮记录](../../campaign/expert100-v2/finale-search/audit.json)、[独立校准证据](calibration.json)与[分支证书](coverage-witness.json)。重新生产前可用 `git diff` 或单独检出的原始文件比较结果。浏览器脚本会启动临时配置，操作游戏按钮，并保存截图与真实局面比对记录。[浏览器步骤与入口](compatibility.md)
