# Stage4.3 图鉴美术冻结与独立验收

独立工作目录为 samples/v1430。资源从 D:/AnimalCatcher 下的历史验收包和冻结目录读取，工作成果写入同级新目录。完整交付的 [说明](REPORT.md) 在交付根目录阅读，里面的相对链接以解压后的文件为准。

## 复验

收件人仅需解压、直接打开 review.html。本地完整性检查使用解压目录下的 verify.py。分发的脚本不依赖研发仓库或旧包。

## 研发环境与生成顺序

从本仓库根目录运行。Windows，Node 24，仓库依赖 playwright-core，本地 Chrome。使用支持 WebP 的 Pillow。图像编解码工具 sharp 0.34.5 安装于独立路径 D:/AnimalCatcher/v120-stage4.3-tools/node_modules，未更改工程依赖。平台检查仅获取两份官方公开文档。需要保留旧标签、旧包与本机只读源；请勿在已交付目录内重新制作，如有变化另建版本。

1. 核验历史来源。执行 `python -B -X utf8 samples/v1430/freeze/finalize.py`。建立 animal-catcher-210-art-v1.2.0-final，并将完整副本复制到 v120-stage4.3-final 下，子目录保留原名。基线脚本核验已存在文件并拒绝覆盖差异。
2. 在独立目录生成存档、运行副本、卡片和界面。顺序为 `node samples/v1430/saves/build.mjs`、`node samples/v1430/saves/check.mjs`、`node samples/v1430/runtime/build.cjs`、`node samples/v1430/runtime/thumb.cjs`、`node samples/v1430/ui/install.cjs`。
3. 运行 `./samples/v1430/plan/platform.ps1`，复制 plan/stage5.md 到交付目录的 reports。执行 `python -B -X utf8 samples/v1430/plan/size.py`、`node samples/v1430/test/browser.mjs`、`node samples/v1430/test/compare.mjs`、`node samples/v1430/test/perf.mjs`。末项仅测试当前版。perf-hd-list.json 与 perf-thumbs-no-cache.json 为本轮两次优化之前实测的历史对照，保留原始值。
4. 执行 `python -B -X utf8 samples/v1430/plan/reports.py` 生成报告。REPORT.md 记录本次定稿读数，重测数据另存对照。执行 `python -B -X utf8 samples/v1430/release/package.py --check-only` 检查工作副本。在全新交付路径取消 --check-only 将打包、解压并禁网检查四个入口。脚本拒绝覆盖同名正式包。
5. 产物仅为独立图鉴，不包含可直接上传的微信工程。稳定工程、存档与冻结关卡不在写入范围内。
