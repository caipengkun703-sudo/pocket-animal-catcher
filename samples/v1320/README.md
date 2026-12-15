# V1.2.0 Stage3.2　175 关冻结

冻结目录名为 animal-catcher-175-v1.2.0-final。仅在研发分支构建。流程不覆盖 V1.1.0、历史交付物及现有冻结目录，不包含生产接入或微信发布步骤。

## 已核对的交付

- 以 Git 1026b245d89ddd83ed69e39cc98b3f587cc8b190 和原 Stage3.1 交付包为只读输入。第 132 关保留原版。第 135、144、145、159、163、164 关采用指定的同列换位，按原包同步采用对应证明、统计、模拟轨迹、分析分支与路径。旧版额外筛选文件未进入最终包。
- 175 关在共享引擎逐帧重放，逐关实际结果保存在最终包。研发目录的 [audit.json](audit.json) 给出文件数、 SHA-256 索引摘要、复用的历史轨迹局数及验证输出。
- 主索引为 reports/final-175.json，所有文件路径相对交付根。按 category 和 displayOrder 分组排序。旧版样例 ID、内部序号和原始艺术资源不变。stage31Adopted 说明此次换位，selectedProposal 仅指更早 125 关重制阶段。
- ZIP 写入后在临时目录逐文件校验和回放。交付包名为 pocket-animal-catcher-v1.2.0-stage3.2-final.zip，共 50,629,768 字节，SHA-256 为 e6ecd79075575b28a0d162cdeb7afd6875bf4e692d278d9407dab1dfcc5dc601。

## 复核方式

独立解压后在包根用 Node.js 24 运行 `node verify-175.mjs`，无需安装工程依赖。该脚本读取每个清单条目，复核原生协议、六色容量、绑定、换位逆推、证据与逐帧通关。

完整研发复核须使用原工程依赖，包括 Node.js、Python、Pillow、NumPy 和受保护的历史交付物。默认归档根目录为 D:/AnimalCatcher，可设置 ANIMAL_CATCHER_OUTPUT。以下命令在仓库根执行。

```powershell
node samples/v1320/freeze.mjs --check
python -B -X utf8 samples/v1320/pack.py
```

首条重读历史包并在内存重建数据，以字节比较已存在的冻结目录。第二条对已存在的最终 ZIP 再解包校验。首次在尚无冻结目录的独立归档根构建时使用 `node samples/v1320/freeze.mjs` 再执行 pack.py。压缩包采用确定的归档时间，时间戳不用作验证时间。
