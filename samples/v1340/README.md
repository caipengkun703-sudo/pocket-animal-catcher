# V1.2.0 Stage3.4 · 210 关正式内容冻结

本目录仅保存冻结工具。正式内容由 Stage3.3 已验收压缩包派生，保留完整 candidate-210/ 字节流至 content/，不安装到游戏目录。禁止把正式内容包作为微信工程上传。

## 已封存数据复核

在干净的解压副本内进入 animal-catcher-210-v1.2.0-final。Node.js 24 可直接执行 `node verify.mjs`，不安装依赖。脚本按根清单及已知 Stage3.3 摘要检查，调用包内原始验证程序进行离线复演，重新计算索引与图像校验结果。测试使用的冻结目录必须保持干净。

源 ZIP 的 SHA-256 固定为 fe554101812b49aad6ed3b303db26eb678570bd7ea1158c608d61072e25eb16f。源索引 SHA-256 固定为 5e53b3d4d306734aced88e31c99da3252f44bcf8e628deab2fbe10c4b6f53879。

## 本次生成顺序

本轮在 feature/v1.2.0-animal-expansion 分支使用独立的 samples/v1340/。生成依赖本地归档、Stage4.1 样例、Git 工作区、Chrome、Playwright、Python 3、Pillow 和 Node.js 24。以下是生成过程记录，禁止在已冻结的目录重新生成。

1. 记录稳定分支工作区、正式上传目录、引擎与评分相关目录初始哈希至外部核对目录 protected-before.json。对本仓库运行 npm test 与 npm run test:wechat，分别保留完整输出。
2. source.py --init 核定原压缩包摘要，逐一对照本地副本，再提取冻结来源。使用包内 content/verify-210.mjs 在本轮重放，写 reports/replay-210.json。
3. gallery.py 根目录核对 130 组原图与 4 组外部预览。build.mjs 根目录生成只读索引，原生图和放大图逐像素核对。12 倍图只为前 125 关从原始矩阵导出，其他关沿用原件。
4. 环境变量 FREEZE_DIR 指向冻结目录，执行 node --test samples/v1340/test.mjs，输出 reports/stage34-tests.log。运行 report.py、overview.mjs 根目录。后者以离线 Chrome 生成难度曲线，在 360、1280 两种宽度检查类别、难度、图鉴筛选与查找。
5. 冻结工具提交后，seal.py 再核对原交付包、无越界变更、根目录清单和现有回放。封装 ZIP 后建立全新的验证副本，逐成员核对 SHA-256，再用该副本运行工具对比两次复演结果。ZIP 摘要以外部 .sha256 文件交付。

正式内容和历史报告分开保存。Stage4.1 待审资源只在图鉴清单列出路径与摘要。没有重跑模拟、重新分配分数或修改生产数据。
